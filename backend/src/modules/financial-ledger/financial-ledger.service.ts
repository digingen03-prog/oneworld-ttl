import { Injectable, BadRequestException, NotFoundException, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';

export interface LedgerEntryInput {
  accountCode: string;
  entryType: 'DEBIT' | 'CREDIT';
  amount: number;
}

export interface LedgerTransactionFilter {
  page?: number;
  limit?: number;
  search?: string;
  dateFrom?: string;
  dateTo?: string;
  transactionType?: string;
  accountCode?: string;
  bookingReference?: string;
}

const TRANSACTION_TYPE_PREFIXES: Record<string, string[]> = {
  TOPUP: ['TX-TOPUP-', 'LEDGER-HDFC', 'TOPUP-'],
  ALLOCATION: ['TX-ALLOC-', 'LEDGER-ALLOC-'],
  RESERVATION: ['TX-RES-'],
  SETTLEMENT: ['TX-SETTLE-'],
  RELEASE: ['TX-REL-'],
  PAYMENT: ['TX-PAY-'],
  REFUND: ['TX-REFUND-'],
  ADJUSTMENT: ['TX-ADJ-', 'TX-REV-'],
};

function inferTransactionType(reference: string, description: string): string {
  const ref = (reference || '').toUpperCase();
  const desc = (description || '').toUpperCase();

  for (const [type, prefixes] of Object.entries(TRANSACTION_TYPE_PREFIXES)) {
    if (prefixes.some((p) => ref.startsWith(p))) {
      return type;
    }
  }

  if (desc.includes('TOP-UP') || desc.includes('TOPUP') || desc.includes('DEPOSIT')) return 'TOPUP';
  if (desc.includes('ALLOCATION')) return 'ALLOCATION';
  if (desc.includes('RELEASE')) return 'RELEASE';
  if (desc.includes('RESERVATION')) return 'RESERVATION';
  if (desc.includes('SETTLEMENT')) return 'SETTLEMENT';
  if (desc.includes('REFUND')) return 'REFUND';
  if (desc.includes('PAYMENT')) return 'PAYMENT';
  return 'ADJUSTMENT';
}

function roundMoney(v: number): number {
  return Math.round((Number(v) || 0) * 100) / 100;
}

@Injectable()
export class FinancialLedgerService {
  private readonly logger = new Logger(FinancialLedgerService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Post an immutable double-entry ledger transaction.
   * Total debits MUST strictly equal total credits.
   */
  async recordTransaction(
    tx: Prisma.TransactionClient,
    reference: string,
    description: string,
    entries: LedgerEntryInput[],
  ) {
    if (!entries || entries.length < 2) {
      throw new BadRequestException('A double-entry transaction must have at least two entries.');
    }

    let totalDebits = 0;
    let totalCredits = 0;

    for (const entry of entries) {
      if (entry.amount <= 0) {
        throw new BadRequestException('Ledger entry amount must be strictly greater than 0.');
      }
      if (entry.entryType === 'DEBIT') {
        totalDebits += entry.amount;
      } else if (entry.entryType === 'CREDIT') {
        totalCredits += entry.amount;
      }
    }

    // Enforce exact double-entry balance in minor currency units (paise/cents)
    const diff = Math.abs(Math.round(totalDebits * 100) - Math.round(totalCredits * 100));
    if (diff !== 0) {
      throw new BadRequestException(
        `Double-entry imbalance: Total debits (₹${totalDebits.toFixed(2)}) does not equal total credits (₹${totalCredits.toFixed(2)}).`,
      );
    }

    // Resolve accounts
    const accountCodes = entries.map((e) => e.accountCode);
    const accounts = await tx.ledgerAccount.findMany({
      where: { code: { in: accountCodes } },
    });

    const accountMap = new Map(accounts.map((a) => [a.code, a.id]));

    for (const code of accountCodes) {
      if (!accountMap.has(code)) {
        throw new BadRequestException(
          `Ledger account with code ${code} not found in chart of accounts.`,
        );
      }
    }

    // Create LedgerTransaction
    const ledgerTx = await tx.ledgerTransaction.create({
      data: {
        reference,
        description,
      },
    });

    // Create LedgerEntries
    for (const entry of entries) {
      await tx.ledgerEntry.create({
        data: {
          ledgerTransactionId: ledgerTx.id,
          ledgerAccountId: accountMap.get(entry.accountCode)!,
          entryType: entry.entryType,
          amount: new Prisma.Decimal(entry.amount),
        },
      });
    }

    this.logger.log(
      `Posted double-entry ledger transaction ${reference} with balanced total ₹${totalDebits.toFixed(2)}`,
    );
    return ledgerTx;
  }

  /**
   * Read-only: List Chart of Accounts with aggregated debit/credit balances.
   */
  async getLedgerAccounts() {
    const accounts = await this.prisma.ledgerAccount.findMany({
      include: {
        entries: {
          select: {
            entryType: true,
            amount: true,
          },
        },
      },
      orderBy: { code: 'asc' },
    });

    return accounts.map((acc) => {
      let debitTotal = 0;
      let creditTotal = 0;
      for (const e of acc.entries) {
        if (e.entryType === 'DEBIT') debitTotal += Number(e.amount);
        else creditTotal += Number(e.amount);
      }
      debitTotal = roundMoney(debitTotal);
      creditTotal = roundMoney(creditTotal);

      // Standard accounting normal balance sign
      const netBalance =
        acc.type === 'ASSET' || acc.type === 'EXPENSE'
          ? roundMoney(debitTotal - creditTotal)
          : roundMoney(creditTotal - debitTotal);

      return {
        id: acc.id,
        code: acc.code,
        name: acc.name,
        type: acc.type,
        currency: acc.currency,
        isActive: acc.isActive,
        entryCount: acc.entries.length,
        debitTotal,
        creditTotal,
        netBalance,
      };
    });
  }

  /**
   * Read-only: Paginated & filtered General Ledger transactions for Super Admin.
   */
  async getLedgerTransactions(filter: LedgerTransactionFilter = {}) {
    const page = Math.max(1, Number(filter.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(filter.limit) || 20));
    const skip = (page - 1) * limit;

    const where: Prisma.LedgerTransactionWhereInput = {};
    const andConditions: Prisma.LedgerTransactionWhereInput[] = [];

    if (filter.search?.trim()) {
      const q = filter.search.trim();
      andConditions.push({
        OR: [
          { reference: { contains: q, mode: 'insensitive' } },
          { description: { contains: q, mode: 'insensitive' } },
        ],
      });
    }

    if (filter.dateFrom) {
      const from = new Date(filter.dateFrom);
      if (!Number.isNaN(from.getTime())) {
        andConditions.push({ postedAt: { gte: from } });
      }
    }

    if (filter.dateTo) {
      const to = new Date(filter.dateTo);
      if (!Number.isNaN(to.getTime())) {
        // Include entire end date when YYYY-MM-DD is provided
        if (/^\d{4}-\d{2}-\d{2}$/.test(filter.dateTo.trim())) {
          to.setUTCHours(23, 59, 59, 999);
        }
        andConditions.push({ postedAt: { lte: to } });
      }
    }

    if (filter.accountCode?.trim()) {
      andConditions.push({
        entries: {
          some: {
            account: {
              code: filter.accountCode.trim(),
            },
          },
        },
      });
    }

    if (filter.transactionType?.trim() && filter.transactionType !== 'ALL') {
      const normalizedType = filter.transactionType.trim().toUpperCase();
      const prefixes = TRANSACTION_TYPE_PREFIXES[normalizedType];
      if (prefixes && prefixes.length > 0) {
        andConditions.push({
          OR: [
            ...prefixes.map((prefix) => ({
              reference: { startsWith: prefix, mode: 'insensitive' as const },
            })),
            {
              description: { contains: normalizedType, mode: 'insensitive' as const },
            },
          ],
        });
      }
    }

    if (filter.bookingReference?.trim()) {
      const refQuery = filter.bookingReference.trim();
      const matchedBookings = await this.prisma.booking.findMany({
        where: {
          OR: [
            { bookingReference: { contains: refQuery, mode: 'insensitive' } },
            { tboPnr: { contains: refQuery, mode: 'insensitive' } },
          ],
        },
        select: {
          id: true,
          bookingReference: true,
          walletReservation: { select: { id: true } },
          payments: { select: { gatewayOrderId: true } },
        },
        take: 25,
      });

      const bookingSearchTokens = new Set<string>([refQuery]);
      for (const b of matchedBookings) {
        bookingSearchTokens.add(b.id);
        bookingSearchTokens.add(b.bookingReference);
        if (b.walletReservation?.id) {
          bookingSearchTokens.add(b.walletReservation.id.slice(0, 8).toUpperCase());
        }
        for (const p of b.payments || []) {
          bookingSearchTokens.add(p.gatewayOrderId);
        }
      }

      andConditions.push({
        OR: Array.from(bookingSearchTokens).flatMap((token) => [
          { reference: { contains: token, mode: 'insensitive' as const } },
          { description: { contains: token, mode: 'insensitive' as const } },
        ]),
      });
    }

    if (andConditions.length > 0) {
      where.AND = andConditions;
    }

    const [totalCount, transactions, globalDebitAgg, globalCreditAgg] = await Promise.all([
      this.prisma.ledgerTransaction.count({ where }),
      this.prisma.ledgerTransaction.findMany({
        where,
        include: {
          entries: {
            include: {
              account: {
                select: {
                  id: true,
                  code: true,
                  name: true,
                  type: true,
                  currency: true,
                },
              },
            },
            orderBy: { entryType: 'asc' },
          },
        },
        orderBy: { postedAt: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.ledgerEntry.aggregate({
        where: { entryType: 'DEBIT' },
        _sum: { amount: true },
      }),
      this.prisma.ledgerEntry.aggregate({
        where: { entryType: 'CREDIT' },
        _sum: { amount: true },
      }),
    ]);

    // Resolve related bookings by matching UUIDs or BK- references in description / payment order IDs
    const bookingRefLookup = await this.resolveRelatedBookingsForTransactions(transactions);

    const items = transactions.map((tx) =>
      this.formatLedgerTransaction(tx, bookingRefLookup.get(tx.id) || null),
    );

    const totalDebits = roundMoney(Number(globalDebitAgg._sum.amount || 0));
    const totalCredits = roundMoney(Number(globalCreditAgg._sum.amount || 0));
    const netImbalance = roundMoney(Math.abs(totalDebits - totalCredits));

    return {
      items,
      pagination: {
        page,
        limit,
        totalCount,
        totalPages: Math.max(1, Math.ceil(totalCount / limit)),
      },
      summary: {
        totalTransactions: totalCount,
        totalDebits,
        totalCredits,
        netImbalance,
        isReconciled: netImbalance < 0.01,
      },
    };
  }

  /**
   * Read-only: Retrieve a single ledger transaction with full entries & related booking info.
   */
  async getLedgerTransactionById(id: string) {
    const tx = await this.prisma.ledgerTransaction.findUnique({
      where: { id },
      include: {
        entries: {
          include: {
            account: {
              select: {
                id: true,
                code: true,
                name: true,
                type: true,
                currency: true,
              },
            },
          },
          orderBy: { entryType: 'asc' },
        },
      },
    });

    if (!tx) {
      throw new NotFoundException(`Ledger transaction ${id} not found.`);
    }

    const bookingLookup = await this.resolveRelatedBookingsForTransactions([tx]);
    return this.formatLedgerTransaction(tx, bookingLookup.get(tx.id) || null);
  }

  private async resolveRelatedBookingsForTransactions(
    transactions: Array<{ id: string; reference: string; description: string }>,
  ): Promise<Map<string, { bookingReference: string; status: string }>> {
    const result = new Map<string, { bookingReference: string; status: string }>();
    if (!transactions.length) return result;

    const bookingIds = new Set<string>();
    const orderIds = new Set<string>();
    const txToBookingId = new Map<string, string>();
    const txToOrderId = new Map<string, string>();

    const uuidRegex = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
    const orderRegex = /ORD-[A-Z0-9-]+/i;

    for (const tx of transactions) {
      const uuidMatch = tx.description.match(uuidRegex);
      if (uuidMatch) {
        bookingIds.add(uuidMatch[0]);
        txToBookingId.set(tx.id, uuidMatch[0]);
      }
      const orderMatch = `${tx.reference} ${tx.description}`.match(orderRegex);
      if (orderMatch) {
        orderIds.add(orderMatch[0].toUpperCase());
        txToOrderId.set(tx.id, orderMatch[0].toUpperCase());
      }
    }

    const [bookingsById, paymentsByOrder] = await Promise.all([
      bookingIds.size > 0
        ? this.prisma.booking.findMany({
            where: { id: { in: Array.from(bookingIds) } },
            select: { id: true, bookingReference: true, status: true },
          })
        : Promise.resolve([]),
      orderIds.size > 0
        ? this.prisma.payment.findMany({
            where: { gatewayOrderId: { in: Array.from(orderIds) } },
            select: {
              gatewayOrderId: true,
              booking: { select: { bookingReference: true, status: true } },
            },
          })
        : Promise.resolve([]),
    ]);

    const bookingMap = new Map(bookingsById.map((b) => [b.id, b]));
    const orderMap = new Map(
      paymentsByOrder.map((p) => [p.gatewayOrderId.toUpperCase(), p.booking]),
    );

    for (const tx of transactions) {
      const bkId = txToBookingId.get(tx.id);
      if (bkId && bookingMap.has(bkId)) {
        const bk = bookingMap.get(bkId)!;
        result.set(tx.id, { bookingReference: bk.bookingReference, status: bk.status });
        continue;
      }
      const ordId = txToOrderId.get(tx.id);
      if (ordId && orderMap.has(ordId)) {
        const bk = orderMap.get(ordId)!;
        result.set(tx.id, { bookingReference: bk.bookingReference, status: bk.status });
      }
    }

    return result;
  }

  private formatLedgerTransaction(
    tx: any,
    relatedBooking: { bookingReference: string; status: string } | null,
  ) {
    let debitTotal = 0;
    let creditTotal = 0;

    const entries = (tx.entries || []).map((entry: any) => {
      const amt = roundMoney(Number(entry.amount));
      if (entry.entryType === 'DEBIT') debitTotal += amt;
      else creditTotal += amt;

      return {
        id: entry.id,
        entryType: entry.entryType,
        amount: amt,
        accountId: entry.ledgerAccountId,
        accountCode: entry.account?.code || '',
        accountName: entry.account?.name || '',
        accountType: entry.account?.type || '',
        currency: entry.account?.currency || 'INR',
        createdAt: entry.createdAt.toISOString(),
      };
    });

    debitTotal = roundMoney(debitTotal);
    creditTotal = roundMoney(creditTotal);
    const isBalanced = Math.abs(debitTotal - creditTotal) < 0.01;

    return {
      id: tx.id,
      reference: tx.reference,
      transactionType: inferTransactionType(tx.reference, tx.description),
      description: tx.description,
      postedAt: tx.postedAt.toISOString(),
      createdAt: tx.createdAt.toISOString(),
      debitTotal,
      creditTotal,
      isBalanced,
      reconciliationStatus: isBalanced ? 'BALANCED' : 'IMBALANCED',
      relatedBookingReference: relatedBooking?.bookingReference || null,
      relatedBookingStatus: relatedBooking?.status || null,
      currency: entries[0]?.currency || 'INR',
      entryCount: entries.length,
      entries,
    };
  }
}
