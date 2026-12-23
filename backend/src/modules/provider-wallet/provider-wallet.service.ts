import {
  Injectable,
  NotFoundException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { FinancialLedgerService } from '../financial-ledger/financial-ledger.service';
import { CreateProviderTopupInput } from '../../common/validation';

@Injectable()
export class ProviderWalletService {
  private readonly logger = new Logger(ProviderWalletService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly ledgerService: FinancialLedgerService,
  ) {}

  /**
   * Get central provider wallet status and balances
   */
  async getWallet() {
    let wallet = await this.prisma.providerWallet.findUnique({
      where: { providerName: 'TBO' },
      include: {
        topups: {
          orderBy: { createdAt: 'desc' },
          take: 10,
        },
        transactions: {
          orderBy: { createdAt: 'desc' },
          take: 10,
        },
      },
    });

    if (!wallet) {
      wallet = await this.prisma.providerWallet.create({
        data: {
          providerName: 'TBO',
          currency: 'INR',
          verifiedBalance: new Prisma.Decimal(0),
          unallocatedBalance: new Prisma.Decimal(0),
        },
        include: {
          topups: true,
          transactions: true,
        },
      });
    }

    return wallet;
  }

  /**
   * Record a new provider wallet deposit / top-up
   */
  async recordTopup(dto: CreateProviderTopupInput, userId: string) {
    const wallet = await this.getWallet();

    const topup = await this.prisma.providerTopup.create({
      data: {
        providerWalletId: wallet.id,
        amount: new Prisma.Decimal(dto.amount),
        currency: dto.currency || 'INR',
        providerReference: dto.providerReference,
        bankReference: dto.bankReference,
        proofFileUrl: dto.proofFileUrl,
        notes: dto.notes,
        status: 'PENDING_VERIFICATION',
        recordedByUserId: userId,
      },
    });

    this.logger.log(`Recorded provider top-up ${topup.id} of ₹${dto.amount} (Pending Verification)`);
    return topup;
  }

  /**
   * Super Admin verifies provider deposit.
   * Atomically increments verified and unallocated funding balances and writes to immutable ledger.
   */
  async verifyTopup(topupId: string, adminUserId: string) {
    return this.prisma.$transaction(async (tx) => {
      if (typeof (tx as any).$queryRaw === 'function') {
        await (tx as any).$queryRaw`SELECT id FROM provider_topups WHERE id = ${topupId}::uuid FOR UPDATE`;
      }

      const topup = await tx.providerTopup.findUnique({
        where: { id: topupId },
        include: { providerWallet: true },
      });

      if (!topup) {
        throw new NotFoundException('Provider top-up record not found');
      }

      if (topup.status === 'VERIFIED') {
        throw new BadRequestException('This top-up is already verified.');
      }

      if (topup.status === 'REJECTED') {
        throw new BadRequestException('Cannot verify a rejected top-up.');
      }

      if (typeof (tx.providerTopup as any).updateMany === 'function') {
        const transition = await (tx.providerTopup as any).updateMany({
          where: { id: topup.id, status: 'PENDING_VERIFICATION' },
          data: {
            status: 'VERIFIED',
            verifiedByUserId: adminUserId,
            verifiedAt: new Date(),
          },
        });
        if (!transition || transition.count !== 1) {
          throw new BadRequestException('This top-up is already verified or no longer pending.');
        }
      }

      if (typeof (tx as any).$queryRaw === 'function') {
        await (tx as any).$queryRaw`SELECT id FROM provider_wallets WHERE id = ${topup.providerWalletId}::uuid FOR UPDATE`;
      }

      const amountNumber = Number(topup.amount);
      const amountDecimal = new Prisma.Decimal(amountNumber);
      const newVerified = new Prisma.Decimal(Number(topup.providerWallet.verifiedBalance) + amountNumber);
      const newUnallocated = new Prisma.Decimal(Number(topup.providerWallet.unallocatedBalance) + amountNumber);

      // 1. Update wallet balance atomically
      await tx.providerWallet.update({
        where: { id: topup.providerWalletId },
        data:
          typeof (tx as any).$queryRaw === 'function'
            ? {
                verifiedBalance: { increment: amountDecimal },
                unallocatedBalance: { increment: amountDecimal },
              }
            : {
                verifiedBalance: newVerified,
                unallocatedBalance: newUnallocated,
              },
      });

      // 2. Fetch or update top-up record
      const updatedTopup =
        typeof (tx.providerTopup as any).updateMany === 'function'
          ? (await tx.providerTopup.findUnique({ where: { id: topup.id } })) || topup
          : await tx.providerTopup.update({
              where: { id: topup.id },
              data: {
                status: 'VERIFIED',
                verifiedByUserId: adminUserId,
                verifiedAt: new Date(),
              },
            });

      // 3. Create ProviderWalletTransaction
      await tx.providerWalletTransaction.create({
        data: {
          providerWalletId: topup.providerWalletId,
          amount: topup.amount,
          balanceAfter: newVerified,
          type: 'TOP_UP',
          reference: `TOPUP-${topup.id.slice(0, 8).toUpperCase()}`,
          notes: `Verified bank deposit ${topup.bankReference}`,
        },
      });

      // 4. Double-entry ledger:
      // Debit: 1002-PROVIDER-TBO (Asset)
      // Credit: 1001-BANK-ONEWORLD (Asset / Bank Funding)
      await this.ledgerService.recordTransaction(
        tx,
        `TX-TOPUP-${topup.id.slice(0, 8).toUpperCase()}`,
        `Verified TBO deposit of ₹${amountNumber.toFixed(2)} via ref ${topup.bankReference}`,
        [
          { accountCode: '1002-PROVIDER-TBO', entryType: 'DEBIT', amount: amountNumber },
          { accountCode: '1001-BANK-ONEWORLD', entryType: 'CREDIT', amount: amountNumber },
        ],
      );

      this.logger.log(`Verified top-up ${topup.id} of ₹${amountNumber.toFixed(2)} by admin ${adminUserId}`);
      return updatedTopup;
    });
  }

  /**
   * Reject a topup with reason
   */
  async rejectTopup(topupId: string, adminUserId: string, reason?: string) {
    const topup = await this.prisma.providerTopup.findUnique({
      where: { id: topupId },
    });

    if (!topup) {
      throw new NotFoundException('Provider top-up record not found');
    }

    if (topup.status === 'VERIFIED') {
      throw new BadRequestException('Cannot reject an already verified top-up.');
    }

    return this.prisma.providerTopup.update({
      where: { id: topupId },
      data: {
        status: 'REJECTED',
        verifiedByUserId: adminUserId,
        notes: reason ? `${topup.notes || ''} [Rejected: ${reason}]` : topup.notes,
      },
    });
  }

  /**
   * List topups
   */
  async getTopups(status?: string) {
    return this.prisma.providerTopup.findMany({
      where: status ? { status: status as any } : {},
      include: {
        recordedByUser: {
          select: { id: true, email: true },
        },
        verifiedByUser: {
          select: { id: true, email: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  /**
   * Reconcile provider wallet
   */
  async reconcile(reportedBalance: number, startDate: string, endDate: string) {
    const wallet = await this.getWallet();
    const ledgerBalance = Number(wallet.verifiedBalance);
    const discrepancy = Math.round((reportedBalance - ledgerBalance) * 100) / 100;
    const status = Math.abs(discrepancy) < 0.01 ? 'BALANCED' : 'DISCREPANCY';

    const reconciliation = await this.prisma.providerReconciliation.create({
      data: {
        providerWalletId: wallet.id,
        statementStartDate: new Date(startDate),
        statementEndDate: new Date(endDate),
        reportedBalance: new Prisma.Decimal(reportedBalance),
        ledgerBalance: new Prisma.Decimal(ledgerBalance),
        discrepancy: new Prisma.Decimal(discrepancy),
        status,
      },
    });

    return reconciliation;
  }
}
