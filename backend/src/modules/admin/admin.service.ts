import { Injectable, Logger, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { getTboConfig, getTboStatusLabels } from '../../integrations/tbo/tbo.config';

@Injectable()
export class AdminService {
  private readonly logger = new Logger(AdminService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Read-only deployment environment & TBO ticketing mode visibility (never exposes credentials)
   */
  getSystemTicketingMode() {
    const tboConfig = getTboConfig();
    const statusLabels = getTboStatusLabels(tboConfig);
    return {
      nodeEnv: process.env.NODE_ENV || 'development',
      tboEnvironment: tboConfig.environment,
      liveTicketingEnabled: tboConfig.liveTicketingEnabled,
      environmentLabel: statusLabels.environmentLabel,
      ticketingLabel: statusLabels.ticketingLabel,
      modeLabel: statusLabels.modeLabel,
      bookingDraftExpiryMinutes: parseInt(
        process.env.BOOKING_DRAFT_EXPIRY_MINUTES || '30',
        10,
      ),
      readOnlyNotice:
        'Environment and ticketing mode are enforced strictly by server-side deployment configuration (TBO_ENVIRONMENT and TBO_LIVE_TICKETING_ENABLED) and cannot be modified via API or frontend.',
    };
  }

  /**
   * Aggregate operational, financial, and booking metrics across the platform
   */
  async getDashboardStats() {
    const [
      totalCustomers,
      totalTravelAgencies,
      totalCorporateAccounts,
      activeBusinessAccounts,
      bookingsStats,
      providerWallet,
      businessWallets,
      markupAgg,
      paymentsAgg,
      refundsAgg,
      ledgerTotals,
    ] = await Promise.all([
      // Accounts
      this.prisma.businessAccount.count({ where: { type: 'INDIVIDUAL' } }),
      this.prisma.businessAccount.count({ where: { type: 'TRAVEL_AGENCY' } }),
      this.prisma.businessAccount.count({ where: { type: 'CORPORATE' } }),
      this.prisma.businessAccount.count({ where: { status: 'ACTIVE' } }),

      // Bookings counts
      this.prisma.booking.groupBy({
        by: ['status'],
        _count: true,
      }),

      // Provider Wallet
      this.prisma.providerWallet.findUnique({
        where: { providerName: 'TBO' },
      }),

      // Business Wallets aggregation
      this.prisma.businessWallet.aggregate({
        _sum: {
          availableBalance: true,
          reservedBalance: true,
        },
        _count: true,
      }),

      // Financial Markups and Provider Fares from Bookings
      this.prisma.booking.aggregate({
        where: { status: { in: ['TICKETED', 'BOOKED', 'PAYMENT_CONFIRMED'] } },
        _sum: {
          totalProviderFare: true,
          totalTax: true,
          totalMarkup: true,
          totalSellingPrice: true,
        },
        _count: true,
      }),

      // Payments
      this.prisma.payment.aggregate({
        where: { status: 'SUCCESS' },
        _sum: { amount: true },
      }),

      // Refunds
      this.prisma.refund.aggregate({
        where: { status: 'COMPLETED' },
        _sum: { amount: true },
      }),

      // Real Double-Entry Ledger Debit/Credit Balance Verification
      this.prisma.ledgerEntry.groupBy({
        by: ['entryType'],
        _sum: { amount: true },
      }),
    ]);

    // Format booking status map
    let totalBookings = 0;
    let ticketedBookings = 0;
    let pendingBookings = 0;
    let failedBookings = 0;

    for (const b of bookingsStats) {
      totalBookings += b._count;
      if (b.status === 'TICKETED') ticketedBookings += b._count;
      if (['DRAFT', 'PENDING_PAYMENT', 'PAYMENT_CONFIRMED', 'PROCESSING', 'PENDING_VERIFICATION'].includes(b.status)) {
        pendingBookings += b._count;
      }
      if (b.status === 'FAILED') failedBookings += b._count;
    }

    const totalAvailableBusinessBalance = Number(businessWallets._sum.availableBalance || 0);
    const totalReservedBusinessBalance = Number(businessWallets._sum.reservedBalance || 0);
    const totalBusinessWalletBalances = totalAvailableBusinessBalance + totalReservedBusinessBalance;

    let totalLedgerDebits = 0;
    let totalLedgerCredits = 0;
    for (const row of ledgerTotals || []) {
      if (row.entryType === 'DEBIT') {
        totalLedgerDebits += Number(row._sum.amount || 0);
      } else if (row.entryType === 'CREDIT') {
        totalLedgerCredits += Number(row._sum.amount || 0);
      }
    }
    const netImbalance = Math.round((totalLedgerDebits - totalLedgerCredits) * 100) / 100;
    const isBalanced = Math.abs(netImbalance) < 0.01;
    const tboConfig = getTboConfig();
    const flightEngineOnline = Boolean(tboConfig.userName && tboConfig.password);

    return {
      accounts: {
        totalCustomers,
        totalTravelAgencies,
        totalCorporateAccounts,
        activeBusinessAccounts,
        totalAccounts: totalCustomers + totalTravelAgencies + totalCorporateAccounts,
      },
      bookings: {
        total: totalBookings,
        ticketed: ticketedBookings,
        pending: pendingBookings,
        failed: failedBookings,
      },
      providerWallet: {
        currency: providerWallet?.currency || 'INR',
        verifiedFunding: Number(providerWallet?.verifiedBalance || 0),
        unallocatedFunding: Number(providerWallet?.unallocatedBalance || 0),
        recordedBalance: Number(providerWallet?.verifiedBalance || 0),
      },
      businessWallets: {
        count: businessWallets._count,
        totalAvailable: totalAvailableBusinessBalance,
        totalReserved: totalReservedBusinessBalance,
        totalBalances: totalBusinessWalletBalances,
      },
      financialLedger: {
        totalProviderFare: Number(markupAgg._sum.totalProviderFare || 0),
        totalTax: Number(markupAgg._sum.totalTax || 0),
        totalSellingPrice: Number(markupAgg._sum.totalSellingPrice || 0),
        totalGrossMarkupRevenue: Number(markupAgg._sum.totalMarkup || 0),
        totalPayments: Number(paymentsAgg._sum.amount || 0),
        totalRefunds: Number(refundsAgg._sum.amount || 0),
        totalDebits: Math.round(totalLedgerDebits * 100) / 100,
        totalCredits: Math.round(totalLedgerCredits * 100) / 100,
        netImbalance,
        isBalanced,
      },
      flightEngine: {
        online: flightEngineOnline,
        environment: tboConfig.environment,
        label: flightEngineOnline ? 'Flight Engine Online' : 'Flight Engine Offline',
      },
      systemMode: this.getSystemTicketingMode(),
    };
  }

  /**
   * Financial reports: Bookings
   */
  async getBookingsReport() {
    return this.prisma.booking.findMany({
      include: {
        businessAccount: { select: { id: true, code: true, name: true, type: true } },
        priceBreakdown: true,
        customer: { select: { firstName: true, lastName: true, phone: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  /**
   * Financial reports: Business Wallets
   */
  async getWalletsReport() {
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
        allocations: { take: 5, orderBy: { createdAt: 'desc' } },
        transactions: { take: 10, orderBy: { createdAt: 'desc' } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  /**
   * Financial reports: Markup Revenue
   */
  async getMarkupRevenueReport() {
    const bookings = await this.prisma.booking.findMany({
      where: {
        status: { in: ['TICKETED', 'BOOKED', 'PAYMENT_CONFIRMED'] },
      },
      include: {
        businessAccount: { select: { id: true, code: true, name: true, markupPercentage: true } },
        priceBreakdown: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    const totalMarkup = bookings.reduce((acc, b) => acc + Number(b.totalMarkup), 0);
    const totalSelling = bookings.reduce((acc, b) => acc + Number(b.totalSellingPrice), 0);
    const totalProvider = bookings.reduce((acc, b) => acc + Number(b.totalProviderFare) + Number(b.totalTax), 0);

    return {
      summary: {
        totalGrossMarkupRevenue: totalMarkup,
        totalSellingPrice: totalSelling,
        totalProviderFareCost: totalProvider,
        bookingCount: bookings.length,
      },
      items: bookings,
    };
  }

  /**
   * Provider Transaction Logs & Audit Logs
   */
  async getProviderLogs() {
    return this.prisma.bookingProviderLog.findMany({
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }

  /**
   * List all registered customers with profile, business linkage, and metrics
   */
  async getAllCustomers() {
    const users = await this.prisma.user.findMany({
      where: { role: 'CUSTOMER' },
      include: {
        customer: {
          include: {
            memberships: {
              include: {
                businessAccount: true,
              },
            },
            _count: {
              select: { bookings: true },
            },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return users.map((u) => {
      const primaryMembership = u.customer?.memberships?.[0];
      const businessAccount = primaryMembership?.businessAccount;
      return {
        id: u.id,
        email: u.email,
        isActive: u.isActive,
        isVerified: u.isVerified,
        createdAt: u.createdAt,
        name: u.customer ? `${u.customer.firstName} ${u.customer.lastName || ''}`.trim() : u.email,
        phone: u.customer?.phone || null,
        city: u.customer?.city || null,
        country: u.customer?.country || null,
        accountType: businessAccount ? businessAccount.type : 'INDIVIDUAL',
        businessAccount: businessAccount
          ? {
              id: businessAccount.id,
              name: businessAccount.name,
              code: businessAccount.code,
              type: businessAccount.type,
            }
          : null,
        totalBookings: u.customer?._count?.bookings || 0,
      };
    });
  }

  /**
   * Toggle customer active / suspended status
   */
  async toggleCustomerStatus(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('Customer user account not found');
    }
    if (user.role === 'SUPER_ADMIN') {
      throw new BadRequestException('Cannot toggle status of a SUPER_ADMIN account via customer management.');
    }
    return this.prisma.user.update({
      where: { id: userId },
      data: { isActive: !user.isActive },
    });
  }

  async getAuditLogs(limit = 100) {
    return this.prisma.auditLog.findMany({
      orderBy: { createdAt: 'desc' },
      take: Math.min(Math.max(limit, 1), 500),
      include: {
        user: { select: { email: true, role: true } },
      },
    });
  }
}
