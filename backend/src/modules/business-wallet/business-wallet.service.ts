import {
  Injectable,
  BadRequestException,
  NotFoundException,
  Logger,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { FinancialLedgerService } from '../financial-ledger/financial-ledger.service';
import { AllocateWalletFundsInput } from '../../common/validation';
import { WalletReservationStatus, WalletTransactionType } from '../../common/types';

@Injectable()
export class BusinessWalletService {
  private readonly logger = new Logger(BusinessWalletService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly ledgerService: FinancialLedgerService,
  ) {}

  /**
   * Get or create wallet for a business account (initialized strictly with ₹0 balance)
   */
  async getOrCreateWallet(tx: Prisma.TransactionClient, businessAccountId: string) {
    let wallet = await tx.businessWallet.findUnique({
      where: { businessAccountId },
    });

    if (!wallet) {
      wallet = await tx.businessWallet.create({
        data: {
          businessAccountId,
          availableBalance: new Prisma.Decimal(0),
          reservedBalance: new Prisma.Decimal(0),
          currency: 'INR',
        },
      });
      this.logger.log(`Initialized business wallet for account ${businessAccountId} with 0 balance`);
    }

    return wallet;
  }

  /**
   * Super Admin allocates funds from verified unallocated provider pool to a B2B business wallet.
   * Atomically verifies that sufficient unallocated funds exist before deducting.
   */
  async allocateFunds(dto: AllocateWalletFundsInput, adminUserId: string) {
    if (dto.amount <= 0) {
      throw new BadRequestException('Allocation amount must be strictly greater than 0.');
    }

    return this.prisma.$transaction(async (tx) => {
      // 1. Verify business account is active
      const account = await tx.businessAccount.findUnique({
        where: { id: dto.businessAccountId },
      });

      if (!account) {
        throw new NotFoundException('Business account not found');
      }

      if (account.type === 'INDIVIDUAL') {
        throw new BadRequestException(
          'Individual customer accounts cannot hold or receive B2B business wallet allocations.',
        );
      }

      if (account.status !== 'ACTIVE') {
        throw new BadRequestException(`Cannot allocate funds to account with status ${account.status}`);
      }

      // 2. Acquire PostgreSQL row-level lock on central TBO provider wallet (consistent lock order: provider_wallets -> business_wallets)
      if (typeof (tx as any).$queryRaw === 'function') {
        await (tx as any).$queryRaw`SELECT id FROM provider_wallets WHERE provider_name = 'TBO' FOR UPDATE`;
      }

      // Fetch central TBO provider wallet and verify unallocated funds
      let providerWallet = await tx.providerWallet.findUnique({
        where: { providerName: 'TBO' },
      });

      if (!providerWallet) {
        providerWallet = await tx.providerWallet.create({
          data: {
            providerName: 'TBO',
            currency: 'INR',
            verifiedBalance: new Prisma.Decimal(0),
            unallocatedBalance: new Prisma.Decimal(0),
          },
        });
      }

      const amountDecimal = new Prisma.Decimal(dto.amount);
      const availableUnallocated = Number(providerWallet.unallocatedBalance);
      if (availableUnallocated < dto.amount) {
        throw new BadRequestException(
          `Insufficient unallocated provider funds. Available unallocated: ₹${availableUnallocated.toFixed(2)}, Requested: ₹${dto.amount.toFixed(2)}. Please record and verify a provider top-up first.`,
        );
      }

      // 3. Atomically decrement provider unallocated pool with gte balance guard & log transfer transaction
      const newUnallocated = new Prisma.Decimal(
        Math.round((availableUnallocated - dto.amount) * 100) / 100,
      );
      if (typeof (tx.providerWallet as any).updateMany === 'function') {
        const decResult = await (tx.providerWallet as any).updateMany({
          where: {
            id: providerWallet.id,
            unallocatedBalance: { gte: amountDecimal },
          },
          data: { unallocatedBalance: { decrement: amountDecimal } },
        });
        if (!decResult || decResult.count !== 1) {
          throw new BadRequestException(
            `Insufficient unallocated provider funds. Available unallocated: ₹${availableUnallocated.toFixed(2)}, Requested: ₹${dto.amount.toFixed(2)}. Please record and verify a provider top-up first.`,
          );
        }
      } else {
        await tx.providerWallet.update({
          where: { id: providerWallet.id },
          data: { unallocatedBalance: newUnallocated },
        });
      }

      if ((tx as any).providerWalletTransaction?.create) {
        await tx.providerWalletTransaction.create({
          data: {
            providerWalletId: providerWallet.id,
            amount: amountDecimal,
            balanceAfter: newUnallocated,
            type: 'WALLET_ALLOCATION_DEBIT',
            reference: dto.reference,
            notes: `Transferred ₹${dto.amount.toFixed(2)} to ${account.name} (${account.code})`,
          },
        });
      }

      // 4. Lock business wallet row and atomically increment available balance
      const wallet = await this.getOrCreateWallet(tx, dto.businessAccountId);
      if (typeof (tx as any).$queryRaw === 'function') {
        await (tx as any).$queryRaw`SELECT id FROM business_wallets WHERE id = ${wallet.id}::uuid FOR UPDATE`;
      }
      const lockedWallet =
        (await tx.businessWallet.findUnique({ where: { id: wallet.id } })) || wallet;
      const newAvailable = new Prisma.Decimal(
        Math.round((Number(lockedWallet.availableBalance) + dto.amount) * 100) / 100,
      );

      const updatedWallet = await tx.businessWallet.update({
        where: { id: wallet.id },
        data:
          typeof (tx as any).$queryRaw === 'function'
            ? { availableBalance: { increment: amountDecimal } }
            : { availableBalance: newAvailable },
      });

      // 5. Create WalletAllocation record
      const allocation = await tx.walletAllocation.create({
        data: {
          businessWalletId: wallet.id,
          amount: new Prisma.Decimal(dto.amount),
          currency: dto.currency || 'INR',
          reference: dto.reference,
          notes: dto.notes,
          allocatedByUserId: adminUserId,
        },
      });

      // 6. Create WalletTransaction audit entry
      await tx.walletTransaction.create({
        data: {
          businessWalletId: wallet.id,
          type: WalletTransactionType.PROVIDER_FUNDED_ALLOCATION,
          amount: new Prisma.Decimal(dto.amount),
          balanceAfter: newAvailable,
          reference: dto.reference,
        },
      });

      // 7. Balanced Double-Entry Ledger Posting:
      // Debit: 2001-LIAB-UNALLOCATED (Unallocated Provider Funding Pool)
      // Credit: 2002-LIAB-AGENCY-WALLETS or 2003-LIAB-CORP-WALLETS
      const creditAccount =
        account.type === 'CORPORATE' ? '2003-LIAB-CORP-WALLETS' : '2002-LIAB-AGENCY-WALLETS';

      await this.ledgerService.recordTransaction(
        tx,
        `TX-ALLOC-${allocation.id.slice(0, 8).toUpperCase()}`,
        `Internal wallet allocation of ₹${dto.amount.toFixed(2)} to ${account.name} (Ref: ${dto.reference})`,
        [
          { accountCode: '2001-LIAB-UNALLOCATED', entryType: 'DEBIT', amount: dto.amount },
          { accountCode: creditAccount, entryType: 'CREDIT', amount: dto.amount },
        ],
      );

      this.logger.log(
        `Allocated ₹${dto.amount.toFixed(2)} to ${account.name} (${account.code}). Remaining unallocated: ₹${newUnallocated}`,
      );

      return {
        allocation,
        businessWallet: updatedWallet,
        unallocatedBalanceRemaining: Number(newUnallocated),
      };
    });
  }

  /**
   * Resolve the correct liability ledger account for a business account type.
   */
  private getWalletLiabilityAccountCode(accountType?: string | null): string {
    return accountType === 'CORPORATE'
      ? '2003-LIAB-CORP-WALLETS'
      : '2002-LIAB-AGENCY-WALLETS';
  }

  /**
   * Atomically reserve wallet balance for a booking using double-entry ledger.
   * Idempotent if a pending reservation already exists for the same bookingId.
   */
  async reserveWalletBalance(
    tx: Prisma.TransactionClient,
    businessAccountId: string,
    bookingId: string,
    amount: number,
  ) {
    if (amount <= 0) {
      throw new BadRequestException('Reservation amount must be strictly positive.');
    }

    let wallet = await this.getOrCreateWallet(tx, businessAccountId);

    // Lock the business_wallets row first to serialize concurrent reservations
    if (typeof (tx as any).$queryRaw === 'function') {
      await (tx as any).$queryRaw`SELECT id FROM business_wallets WHERE id = ${wallet.id}::uuid FOR UPDATE`;
      wallet = (await tx.businessWallet.findUnique({ where: { id: wallet.id } })) || wallet;
    }

    // Idempotency: if a reservation already exists for this bookingId, do not double-reserve
    if (typeof (tx as any).walletReservation?.findUnique === 'function') {
      const existingReservation = await tx.walletReservation.findUnique({
        where: { bookingId },
      });
      if (existingReservation) {
        this.logger.log(
          `Idempotent reserveWalletBalance for booking ${bookingId}: reservation ${existingReservation.id} already exists (${existingReservation.status})`,
        );
        return { reservation: existingReservation, wallet };
      }
    }

    // Resolve account type so Corporate vs Agency liability ledger accounts stay strictly balanced
    let accountType: string | null = (wallet as any)?.businessAccount?.type || null;
    if (!accountType && (tx as any).businessAccount?.findUnique) {
      const acc = await tx.businessAccount.findUnique({
        where: { id: businessAccountId },
        select: { type: true },
      });
      accountType = acc?.type || null;
    }

    const amountDecimal = new Prisma.Decimal(Math.round(amount * 100) / 100);
    const available = Number(wallet.availableBalance);
    if (available < amount) {
      throw new BadRequestException(
        `Insufficient wallet balance. Available: ₹${available.toFixed(2)}, Required: ₹${amount.toFixed(2)}. Contact One World Travel for a wallet allocation.`,
      );
    }

    const newAvailable = new Prisma.Decimal(Math.round((available - amount) * 100) / 100);
    const newReserved = new Prisma.Decimal(
      Math.round((Number(wallet.reservedBalance) + amount) * 100) / 100,
    );

    // 1. Atomic conditional wallet balance update (prevents negative availableBalance under concurrency)
    let updatedWallet: any;
    if (typeof (tx.businessWallet as any).updateMany === 'function') {
      const res = await (tx.businessWallet as any).updateMany({
        where: {
          id: wallet.id,
          availableBalance: { gte: amountDecimal },
        },
        data: {
          availableBalance: { decrement: amountDecimal },
          reservedBalance: { increment: amountDecimal },
        },
      });
      if (!res || res.count !== 1) {
        throw new BadRequestException(
          `Insufficient wallet balance. Available: ₹${available.toFixed(2)}, Required: ₹${amount.toFixed(2)}. Contact One World Travel for a wallet allocation.`,
        );
      }
      updatedWallet = await tx.businessWallet.findUnique({ where: { id: wallet.id } });
    } else {
      updatedWallet = await tx.businessWallet.update({
        where: { id: wallet.id },
        data: {
          availableBalance: newAvailable,
          reservedBalance: newReserved,
        },
      });
    }

    // 2. Create WalletReservation record
    const reservation = await tx.walletReservation.create({
      data: {
        businessWalletId: wallet.id,
        bookingId,
        amount: new Prisma.Decimal(amount),
        status: WalletReservationStatus.PENDING,
      },
    });

    // 3. Create WalletTransaction audit record
    await tx.walletTransaction.create({
      data: {
        businessWalletId: wallet.id,
        type: WalletTransactionType.BOOKING_RESERVATION,
        amount: new Prisma.Decimal(amount),
        balanceAfter: newAvailable,
        reference: `RES-${reservation.id.slice(0, 8).toUpperCase()}`,
        bookingId,
      },
    });

    // 4. Record double-entry ledger transaction:
    // Debit: 2002-LIAB-AGENCY-WALLETS or 2003-LIAB-CORP-WALLETS
    // Credit: 2004-LIAB-RESERVATIONS
    const walletLiabilityCode = this.getWalletLiabilityAccountCode(accountType);
    await this.ledgerService.recordTransaction(
      tx,
      `TX-RES-${reservation.id.slice(0, 8).toUpperCase()}`,
      `Wallet balance reservation for booking ${bookingId}`,
      [
        { accountCode: walletLiabilityCode, entryType: 'DEBIT', amount },
        { accountCode: '2004-LIAB-RESERVATIONS', entryType: 'CREDIT', amount },
      ],
    );

    this.logger.log(
      `Reserved ₹${amount.toFixed(2)} on wallet ${wallet.id} (${walletLiabilityCode}) for booking ${bookingId}`,
    );
    return { reservation, wallet: updatedWallet };
  }

  /**
   * Settle a pending wallet reservation when ticket is confirmed.
   * Charges selling price to agency wallet and debits provider fare from TBO provider wallet,
   * cleanly crediting gross markup revenue.
   */
  async settleWalletReservation(
    tx: Prisma.TransactionClient,
    bookingId: string,
    providerFare?: number,
    markupAmount?: number,
  ) {
    if (typeof (tx as any).$queryRaw === 'function') {
      await (tx as any).$queryRaw`SELECT id FROM wallet_reservations WHERE booking_id = ${bookingId}::uuid FOR UPDATE`;
    }

    const reservation = await tx.walletReservation.findUnique({
      where: { bookingId },
      include: {
        businessWallet: {
          include: { businessAccount: true },
        },
      },
    });

    if (!reservation) {
      return null;
    }

    if (reservation.status !== WalletReservationStatus.PENDING) {
      return reservation;
    }

    // 0. Atomic status transition guard PENDING -> SETTLED
    if (typeof (tx.walletReservation as any).updateMany === 'function') {
      const transition = await (tx.walletReservation as any).updateMany({
        where: { id: reservation.id, status: WalletReservationStatus.PENDING },
        data: { status: WalletReservationStatus.SETTLED },
      });
      if (!transition || transition.count !== 1) {
        return tx.walletReservation.findUnique({ where: { id: reservation.id } });
      }
    }

    const sellingPrice = Math.round(Number(reservation.amount) * 100) / 100;
    const rawProviderFare =
      providerFare !== undefined ? Math.round(Number(providerFare) * 100) / 100 : sellingPrice;
    const resolvedProviderFare = Math.min(sellingPrice, Math.max(0, rawProviderFare));
    const resolvedMarkup = Math.round(Math.max(0, sellingPrice - resolvedProviderFare) * 100) / 100;
    const wallet = reservation.businessWallet;
    const newReserved = new Prisma.Decimal(
      Math.round(Math.max(0, Number(wallet.reservedBalance) - sellingPrice) * 100) / 100,
    );

    // 1. Update Wallet (reduce reserved balance; available was already reduced at reservation)
    await tx.businessWallet.update({
      where: { id: wallet.id },
      data: { reservedBalance: newReserved },
    });

    // 2. Mark reservation settled
    const updatedReservation = await tx.walletReservation.update({
      where: { id: reservation.id },
      data: { status: WalletReservationStatus.SETTLED },
    });

    // 3. Create WalletTransaction
    await tx.walletTransaction.create({
      data: {
        businessWalletId: wallet.id,
        type: WalletTransactionType.BOOKING_DEDUCTION,
        amount: new Prisma.Decimal(sellingPrice),
        balanceAfter: wallet.availableBalance,
        reference: `SETTLE-${reservation.id.slice(0, 8).toUpperCase()}`,
        bookingId,
      },
    });

    // 4. Update TBO Provider Wallet verified balance (deduct actual provider fare)
    const providerWallet = tx.providerWallet
      ? await tx.providerWallet.findUnique({
          where: { providerName: 'TBO' },
        })
      : null;

    if (providerWallet) {
      const newVerified = new Prisma.Decimal(Math.max(0, Number(providerWallet.verifiedBalance) - resolvedProviderFare));
      await tx.providerWallet.update({
        where: { id: providerWallet.id },
        data: { verifiedBalance: newVerified },
      });

      await tx.providerWalletTransaction.create({
        data: {
          providerWalletId: providerWallet.id,
          amount: new Prisma.Decimal(resolvedProviderFare),
          balanceAfter: newVerified,
          type: 'BOOKING_DEBIT',
          reference: `DEBIT-BOOK-${bookingId.slice(0, 8).toUpperCase()}`,
          notes: `Provider fare debit for ticket issuance ${bookingId}`,
        },
      });
    }

    // 5. Double-entry ledger settlement:
    // Debit: 2004-LIAB-RESERVATIONS (selling price)
    // Credit: 1002-PROVIDER-TBO (provider fare)
    // Credit: 4001-REV-MARKUP (markup difference)
    const ledgerEntries = [
      { accountCode: '2004-LIAB-RESERVATIONS', entryType: 'DEBIT' as const, amount: sellingPrice },
      { accountCode: '1002-PROVIDER-TBO', entryType: 'CREDIT' as const, amount: resolvedProviderFare },
    ];

    if (resolvedMarkup > 0) {
      ledgerEntries.push({
        accountCode: '4001-REV-MARKUP',
        entryType: 'CREDIT' as const,
        amount: resolvedMarkup,
      });
    }

    await this.ledgerService.recordTransaction(
      tx,
      `TX-SETTLE-${reservation.id.slice(0, 8).toUpperCase()}`,
      `Flight ticketing settlement: Selling Price ₹${sellingPrice.toFixed(2)}, Provider Fare ₹${resolvedProviderFare.toFixed(2)}, Markup Revenue ₹${resolvedMarkup.toFixed(2)}`,
      ledgerEntries,
    );

    this.logger.log(
      `Settled reservation for booking ${bookingId}: Selling Price ₹${sellingPrice}, Provider Fare ₹${providerFare}, Markup ₹${markupAmount}`,
    );
    return updatedReservation;
  }

  /**
   * Debit central TBO Provider Wallet when a direct/retail or Super Admin ticket is issued
   * (bookings that did not reserve from an Agency/Corporate BusinessWallet).
   * Idempotent per bookingId.
   */
  async debitProviderWalletForDirectBooking(
    tx: Prisma.TransactionClient,
    bookingId: string,
    providerFare: number,
    sellingPrice: number,
    markupAmount = 0,
    options?: { requireSufficientUnallocated?: boolean },
  ) {
    const resolvedProviderFare = Math.round(Math.max(0, Number(providerFare) || 0) * 100) / 100;
    const resolvedSellingPrice = Math.round(Math.max(resolvedProviderFare, Number(sellingPrice) || 0) * 100) / 100;
    const resolvedMarkup = Math.round(Math.max(0, resolvedSellingPrice - resolvedProviderFare) * 100) / 100;

    if (resolvedProviderFare <= 0 || !(tx as any).providerWallet?.findUnique) {
      return null;
    }

    const debitRef = `DEBIT-BOOK-${bookingId.slice(0, 8).toUpperCase()}`;

    // Idempotency check so repeated reconciliation never double-debits
    if ((tx as any).providerWalletTransaction?.findFirst) {
      const existingDebit = await tx.providerWalletTransaction.findFirst({
        where: { reference: debitRef },
      });
      if (existingDebit) {
        return existingDebit;
      }
    }

    if (typeof (tx as any).$queryRaw === 'function') {
      await (tx as any).$queryRaw`SELECT id FROM provider_wallets WHERE provider_name = 'TBO' FOR UPDATE`;
    }

    const providerWallet = await tx.providerWallet.findUnique({
      where: { providerName: 'TBO' },
    });

    if (!providerWallet) {
      if (options?.requireSufficientUnallocated) {
        throw new BadRequestException(
          'Central Provider Wallet is not initialized. Please record and verify a provider top-up first.',
        );
      }
      return null;
    }

    if (
      options?.requireSufficientUnallocated &&
      Number(providerWallet.unallocatedBalance) < resolvedProviderFare
    ) {
      throw new BadRequestException(
        `Insufficient funds in Central Provider Wallet. Available Pool: ₹${Number(providerWallet.unallocatedBalance).toFixed(2)}, Required: ₹${resolvedProviderFare.toFixed(2)}.`,
      );
    }

    const newVerified = new Prisma.Decimal(
      Math.round(Math.max(0, Number(providerWallet.verifiedBalance) - resolvedProviderFare) * 100) / 100,
    );
    const newUnallocated = new Prisma.Decimal(
      Math.round(Math.max(0, Number(providerWallet.unallocatedBalance) - resolvedProviderFare) * 100) / 100,
    );

    if (
      options?.requireSufficientUnallocated &&
      typeof (tx.providerWallet as any).updateMany === 'function'
    ) {
      const fareDec = new Prisma.Decimal(resolvedProviderFare);
      const res = await (tx.providerWallet as any).updateMany({
        where: {
          id: providerWallet.id,
          unallocatedBalance: { gte: fareDec },
        },
        data: {
          verifiedBalance: { decrement: fareDec },
          unallocatedBalance: { decrement: fareDec },
        },
      });
      if (!res || res.count !== 1) {
        throw new BadRequestException(
          `Insufficient funds in Central Provider Wallet. Available Pool: ₹${Number(providerWallet.unallocatedBalance).toFixed(2)}, Required: ₹${resolvedProviderFare.toFixed(2)}.`,
        );
      }
    } else {
      await tx.providerWallet.update({
        where: { id: providerWallet.id },
        data: {
          verifiedBalance: newVerified,
          unallocatedBalance: newUnallocated,
        },
      });
    }

    const ptx = (tx as any).providerWalletTransaction?.create
      ? await tx.providerWalletTransaction.create({
          data: {
            providerWalletId: providerWallet.id,
            amount: new Prisma.Decimal(resolvedProviderFare),
            balanceAfter: newVerified,
            type: 'BOOKING_DEBIT',
            reference: debitRef,
            notes: `Provider fare debit for direct/admin ticket issuance ${bookingId}`,
          },
        })
      : null;

    // Post balanced double-entry ledger settlement when ledger accounts are available
    if (this.ledgerService && (tx as any).ledgerAccount?.findMany) {
      const ledgerEntries: Array<{
        accountCode: string;
        entryType: 'DEBIT' | 'CREDIT';
        amount: number;
      }> = [
        { accountCode: '2001-LIAB-UNALLOCATED', entryType: 'DEBIT', amount: resolvedSellingPrice },
        { accountCode: '1002-PROVIDER-TBO', entryType: 'CREDIT', amount: resolvedProviderFare },
      ];
      if (resolvedMarkup > 0) {
        ledgerEntries.push({
          accountCode: '4001-REV-MARKUP',
          entryType: 'CREDIT',
          amount: resolvedMarkup,
        });
      }
      await this.ledgerService.recordTransaction(
        tx,
        `TX-DIRECT-${bookingId.slice(0, 8).toUpperCase()}`,
        `Direct/Admin ticket issuance settlement: Provider Fare ₹${resolvedProviderFare.toFixed(2)}, Markup ₹${resolvedMarkup.toFixed(2)}`,
        ledgerEntries,
      );
    }

    this.logger.log(
      `Debited TBO Provider Wallet ₹${resolvedProviderFare.toFixed(2)} for direct booking ${bookingId} (Verified: ₹${newVerified}, Pool: ₹${newUnallocated})`,
    );
    return ptx;
  }

  /**
   * Refund a previous direct Provider Wallet booking debit (e.g. if a pending Super Admin direct booking
   * is cancelled or rejected pre-ticketing). Idempotent per bookingId.
   */
  async refundProviderWalletDirectDebit(
    tx: Prisma.TransactionClient,
    bookingId: string,
    reason = 'Booking cancelled or failed before ticketing',
  ) {
    if (!(tx as any).providerWallet?.findUnique || !(tx as any).providerWalletTransaction?.findFirst) {
      return null;
    }

    const debitRef = `DEBIT-BOOK-${bookingId.slice(0, 8).toUpperCase()}`;
    const refundRef = `REFUND-BOOK-${bookingId.slice(0, 8).toUpperCase()}`;

    const existingRefund = await tx.providerWalletTransaction.findFirst({
      where: { reference: refundRef },
    });
    if (existingRefund) {
      return existingRefund;
    }

    const originalDebit = await tx.providerWalletTransaction.findFirst({
      where: { reference: debitRef, type: 'BOOKING_DEBIT' },
    });
    if (!originalDebit) {
      return null;
    }

    const providerWallet = await tx.providerWallet.findUnique({
      where: { id: originalDebit.providerWalletId },
    });
    if (!providerWallet) {
      return null;
    }

    const refundAmount = Math.round(Number(originalDebit.amount) * 100) / 100;
    const newVerified = new Prisma.Decimal(
      Math.round((Number(providerWallet.verifiedBalance) + refundAmount) * 100) / 100,
    );
    const newUnallocated = new Prisma.Decimal(
      Math.round((Number(providerWallet.unallocatedBalance) + refundAmount) * 100) / 100,
    );

    await tx.providerWallet.update({
      where: { id: providerWallet.id },
      data: {
        verifiedBalance: newVerified,
        unallocatedBalance: newUnallocated,
      },
    });

    const refundTx = await tx.providerWalletTransaction.create({
      data: {
        providerWalletId: providerWallet.id,
        amount: new Prisma.Decimal(refundAmount),
        balanceAfter: newVerified,
        type: 'BOOKING_REFUND',
        reference: refundRef,
        notes: `Refund direct provider debit for booking ${bookingId}: ${reason}`,
      },
    });

    if (this.ledgerService && (tx as any).ledgerAccount?.findMany) {
      await this.ledgerService.recordTransaction(
        tx,
        `TX-REFUND-DIR-${bookingId.slice(0, 8).toUpperCase()}`,
        `Reversal of direct provider wallet debit for booking ${bookingId}: ${reason}`,
        [
          { accountCode: '1002-PROVIDER-TBO', entryType: 'DEBIT', amount: refundAmount },
          { accountCode: '2001-LIAB-UNALLOCATED', entryType: 'CREDIT', amount: refundAmount },
        ],
      );
    }

    this.logger.log(
      `Refunded TBO Provider Wallet ₹${refundAmount.toFixed(2)} for cancelled direct booking ${bookingId}`,
    );
    return refundTx;
  }

  /**
   * Release reserved funds back to available balance if booking fails or times out
   */
  async releaseWalletReservation(
    tx: Prisma.TransactionClient,
    bookingId: string,
    reason = 'Booking cancelled or failed',
  ) {
    if (typeof (tx as any).$queryRaw === 'function') {
      await (tx as any).$queryRaw`SELECT id FROM wallet_reservations WHERE booking_id = ${bookingId}::uuid FOR UPDATE`;
    }

    const reservation = await tx.walletReservation.findUnique({
      where: { bookingId },
      include: {
        businessWallet: {
          include: { businessAccount: true },
        },
      },
    });

    if (!reservation || reservation.status !== WalletReservationStatus.PENDING) {
      return null;
    }

    if (typeof (tx.walletReservation as any).updateMany === 'function') {
      const transition = await (tx.walletReservation as any).updateMany({
        where: { id: reservation.id, status: WalletReservationStatus.PENDING },
        data: { status: WalletReservationStatus.RELEASED },
      });
      if (!transition || transition.count !== 1) {
        return null;
      }
    }

    const amount = Number(reservation.amount);
    const wallet = reservation.businessWallet;

    const newAvailable = new Prisma.Decimal(Number(wallet.availableBalance) + amount);
    const newReserved = new Prisma.Decimal(Math.max(0, Number(wallet.reservedBalance) - amount));

    // 1. Restore balances
    await tx.businessWallet.update({
      where: { id: wallet.id },
      data: {
        availableBalance: newAvailable,
        reservedBalance: newReserved,
      },
    });

    // 2. Mark reservation released
    const updatedReservation = await tx.walletReservation.update({
      where: { id: reservation.id },
      data: { status: WalletReservationStatus.RELEASED },
    });

    // 3. Create reversal transaction
    await tx.walletTransaction.create({
      data: {
        businessWalletId: wallet.id,
        type: WalletTransactionType.RESERVATION_RELEASE,
        amount: new Prisma.Decimal(amount),
        balanceAfter: newAvailable,
        reference: `REL-${reservation.id.slice(0, 8).toUpperCase()}`,
        bookingId,
      },
    });

    // 4. Ledger reversal entry:
    // Debit: 2004-LIAB-RESERVATIONS
    // Credit: 2002-LIAB-AGENCY-WALLETS
    const creditAccount =
      wallet.businessAccount?.type === 'CORPORATE' ? '2003-LIAB-CORP-WALLETS' : '2002-LIAB-AGENCY-WALLETS';

    await this.ledgerService.recordTransaction(
      tx,
      `TX-REL-${reservation.id.slice(0, 8).toUpperCase()}`,
      `Reservation release (${reason}) for booking ${bookingId}`,
      [
        { accountCode: '2004-LIAB-RESERVATIONS', entryType: 'DEBIT', amount },
        { accountCode: creditAccount, entryType: 'CREDIT', amount },
      ],
    );

    this.logger.log(`Released ₹${amount.toFixed(2)} back to wallet for booking ${bookingId}`);
    return updatedReservation;
  }

  /**
   * Process a refund to business wallet
   */
  async refundToWallet(
    businessAccountId: string,
    bookingId: string,
    refundAmount: number,
    reason: string,
  ) {
    if (refundAmount <= 0) {
      throw new BadRequestException('Refund amount must be positive.');
    }

    return this.prisma.$transaction(async (tx) => {
      let wallet = await this.getOrCreateWallet(tx, businessAccountId);
      if (typeof (tx as any).$queryRaw === 'function') {
        await (tx as any).$queryRaw`SELECT id FROM business_wallets WHERE id = ${wallet.id}::uuid FOR UPDATE`;
        wallet = (await tx.businessWallet.findUnique({ where: { id: wallet.id } })) || wallet;
      }

      const refundRef = `REFUND-${bookingId.slice(0, 8).toUpperCase()}`;
      if (typeof (tx as any).walletTransaction?.findFirst === 'function') {
        const existingRefund = await tx.walletTransaction.findFirst({
          where: {
            businessWalletId: wallet.id,
            type: WalletTransactionType.REFUND_CREDIT,
            reference: refundRef,
          },
        });
        if (existingRefund) {
          return {
            walletId: wallet.id,
            refundAmount,
            newAvailableBalance: Number(wallet.availableBalance),
            duplicate: true,
          };
        }
      }

      const refundDecimal = new Prisma.Decimal(Math.round(refundAmount * 100) / 100);
      const newAvailable = new Prisma.Decimal(
        Math.round((Number(wallet.availableBalance) + refundAmount) * 100) / 100,
      );

      await tx.businessWallet.update({
        where: { id: wallet.id },
        data:
          typeof (tx as any).$queryRaw === 'function'
            ? { availableBalance: { increment: refundDecimal } }
            : { availableBalance: newAvailable },
      });

      await tx.walletTransaction.create({
        data: {
          businessWalletId: wallet.id,
          type: WalletTransactionType.REFUND_CREDIT,
          amount: new Prisma.Decimal(refundAmount),
          balanceAfter: newAvailable,
          reference: `REFUND-${bookingId.slice(0, 8).toUpperCase()}`,
          bookingId,
        },
      });

      // Resolve account type so Corporate refunds credit Corporate liability and Agency refunds credit Agency liability
      const account = (tx as any).businessAccount?.findUnique
        ? await tx.businessAccount.findUnique({
            where: { id: businessAccountId },
            select: { type: true },
          })
        : null;
      const creditAccount = this.getWalletLiabilityAccountCode(account?.type);

      // Double-entry ledger for refund:
      // Debit: 1002-PROVIDER-TBO (provider refund credit)
      // Credit: 2002-LIAB-AGENCY-WALLETS or 2003-LIAB-CORP-WALLETS
      await this.ledgerService.recordTransaction(
        tx,
        `TX-REFUND-${bookingId.slice(0, 8).toUpperCase()}`,
        `Booking refund credit (${reason}) for ${bookingId}`,
        [
          { accountCode: '1002-PROVIDER-TBO', entryType: 'DEBIT', amount: refundAmount },
          { accountCode: creditAccount, entryType: 'CREDIT', amount: refundAmount },
        ],
      );

      return {
        walletId: wallet.id,
        refundAmount,
        newBalance: Number(newAvailable),
      };
    });
  }

  /**
   * Get wallet summary and statement for an authenticated business account
   */
  async getWalletDetails(businessAccountId: string) {
    const account = await this.prisma.businessAccount.findUnique({
      where: { id: businessAccountId },
      include: {
        wallet: {
          include: {
            transactions: {
              orderBy: { createdAt: 'desc' },
              take: 20,
            },
            reservations: {
              where: { status: 'PENDING' },
              orderBy: { createdAt: 'desc' },
            },
            allocations: {
              orderBy: { createdAt: 'desc' },
              take: 10,
            },
          },
        },
      },
    });

    if (!account) {
      throw new NotFoundException('Business account not found');
    }

    if (account.type === 'INDIVIDUAL') {
      throw new BadRequestException('Individual customer accounts do not have a B2B business wallet.');
    }

    return {
      businessAccountId: account.id,
      businessAccountName: account.name,
      businessAccountType: account.type,
      wallet: account.wallet
        ? {
            id: account.wallet.id,
            availableBalance: Number(account.wallet.availableBalance),
            reservedBalance: Number(account.wallet.reservedBalance),
            totalBalance: Number(account.wallet.availableBalance) + Number(account.wallet.reservedBalance),
            currency: account.wallet.currency,
            recentTransactions: account.wallet.transactions,
            pendingReservations: account.wallet.reservations,
            recentAllocations: account.wallet.allocations,
          }
        : null,
    };
  }

  /**
   * Get full transaction history
   */
  async getTransactions(businessAccountId: string) {
    const account = await this.prisma.businessAccount.findUnique({
      where: { id: businessAccountId },
      select: { type: true },
    });

    if (account?.type === 'INDIVIDUAL') {
      throw new BadRequestException('Individual customer accounts do not have a B2B business wallet.');
    }

    const wallet = await this.prisma.businessWallet.findUnique({
      where: { businessAccountId },
    });

    if (!wallet) {
      return [];
    }

    return this.prisma.walletTransaction.findMany({
      where: { businessWalletId: wallet.id },
      orderBy: { createdAt: 'desc' },
    });
  }

  /**
   * Super Admin lists all business wallets with current balances
   */
  async getAllBusinessWallets() {
    return this.prisma.businessWallet.findMany({
      include: {
        businessAccount: {
          select: {
            id: true,
            code: true,
            name: true,
            type: true,
            status: true,
            markupPercentage: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  /**
   * Super Admin lists all allocations
   */
  async getAllAllocations() {
    return this.prisma.walletAllocation.findMany({
      include: {
        businessWallet: {
          include: {
            businessAccount: {
              select: { id: true, code: true, name: true, type: true },
            },
          },
        },
        allocatedByUser: {
          select: { id: true, email: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }
}
