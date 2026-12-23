import { Injectable, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';

@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  async getBusinessAccountReport(
    businessAccountId: string,
    accountType: 'TRAVEL_AGENCY' | 'CORPORATE',
    filters?: { from?: string; to?: string },
  ) {
    if (!businessAccountId) {
      throw new ForbiddenException('Active business account required for reports.');
    }

    const where: any = { businessAccountId };
    if (filters?.from || filters?.to) {
      where.createdAt = {};
      if (filters.from) where.createdAt.gte = new Date(filters.from);
      if (filters.to) {
        const end = new Date(filters.to);
        end.setHours(23, 59, 59, 999);
        where.createdAt.lte = end;
      }
    }

    const [bookings, wallet] = await Promise.all([
      this.prisma.booking.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          bookingReference: true,
          status: true,
          totalSellingPrice: true,
          currency: true,
          origin: true,
          destination: true,
          departureDate: true,
          createdAt: true,
          segments: {
            take: 1,
            select: { airlineCode: true },
          },
          passengers: {
            select: { firstName: true, lastName: true, type: true },
          },
        },
      }),
      this.prisma.businessWallet.findUnique({
        where: { businessAccountId },
        select: {
          availableBalance: true,
          reservedBalance: true,
          currency: true,
          transactions: {
            orderBy: { createdAt: 'desc' },
            take: 100,
            select: {
              id: true,
              type: true,
              amount: true,
              balanceAfter: true,
              reference: true,
              createdAt: true,
            },
          },
        },
      }),
    ]);

    const totalBookings = bookings.length;
    const ticketedBookings = bookings.filter((b) => b.status === 'TICKETED').length;
    const cancelledBookings = bookings.filter((b) => b.status === 'CANCELLED').length;
    const pendingBookings = bookings.filter((b) =>
      ['DRAFT', 'PENDING_PAYMENT', 'PAYMENT_CONFIRMED', 'PROCESSING', 'PENDING_VERIFICATION'].includes(
        b.status,
      ),
    ).length;

    const totalBookingValue = bookings
      .filter((b) => b.status !== 'CANCELLED' && b.status !== 'FAILED')
      .reduce((sum, b) => sum + Number(b.totalSellingPrice || 0), 0);

    const byMonthMap = new Map<string, { period: string; bookings: number; value: number }>();
    const byAirlineMap = new Map<string, { airline: string; bookings: number; value: number }>();
    const byRouteMap = new Map<string, { route: string; bookings: number; value: number }>();
    const byTravellerMap = new Map<string, { traveller: string; bookings: number; value: number }>();

    for (const b of bookings) {
      const value = Number(b.totalSellingPrice || 0);
      const period = b.createdAt.toISOString().slice(0, 7);
      const monthRec = byMonthMap.get(period) || { period, bookings: 0, value: 0 };
      monthRec.bookings += 1;
      monthRec.value += value;
      byMonthMap.set(period, monthRec);

      const airline = b.segments?.[0]?.airlineCode || 'UNKNOWN';
      const airRec = byAirlineMap.get(airline) || { airline, bookings: 0, value: 0 };
      airRec.bookings += 1;
      airRec.value += value;
      byAirlineMap.set(airline, airRec);

      const route = `${b.origin || '?'} - ${b.destination || '?'}`;
      const routeRec = byRouteMap.get(route) || { route, bookings: 0, value: 0 };
      routeRec.bookings += 1;
      routeRec.value += value;
      byRouteMap.set(route, routeRec);

      const leadPax = b.passengers?.[0]
        ? `${b.passengers[0].firstName} ${b.passengers[0].lastName}`.trim()
        : 'Unassigned';
      const paxRec = byTravellerMap.get(leadPax) || { traveller: leadPax, bookings: 0, value: 0 };
      paxRec.bookings += 1;
      paxRec.value += value;
      byTravellerMap.set(leadPax, paxRec);
    }

    return {
      accountType,
      currency: wallet?.currency || bookings[0]?.currency || 'INR',
      summary: {
        totalBookings,
        ticketedBookings,
        cancelledBookings,
        pendingBookings,
        totalBookingValue: Math.round(totalBookingValue * 100) / 100,
        availableWalletBalance: Number(wallet?.availableBalance || 0),
        reservedWalletBalance: Number(wallet?.reservedBalance || 0),
      },
      byPeriod: Array.from(byMonthMap.values()).sort((a, b) => b.period.localeCompare(a.period)),
      byAirline: Array.from(byAirlineMap.values()).sort((a, b) => b.value - a.value),
      byRoute: Array.from(byRouteMap.values()).sort((a, b) => b.value - a.value),
      byTraveller: Array.from(byTravellerMap.values()).sort((a, b) => b.value - a.value),
      recentBookings: bookings.slice(0, 50).map((b) => ({
        bookingReference: b.bookingReference,
        status: b.status,
        paymentStatus:
          b.status === 'TICKETED' || b.status === 'PAYMENT_CONFIRMED'
            ? 'SETTLED'
            : b.status === 'CANCELLED'
              ? 'CANCELLED'
              : 'PENDING',
        route: `${b.origin} → ${b.destination}`,
        airlineCode: b.segments?.[0]?.airlineCode || '-',
        departureDate: b.departureDate,
        sellingPrice: Number(b.totalSellingPrice || 0),
        currency: b.currency,
        leadPassenger: b.passengers?.[0]
          ? `${b.passengers[0].firstName} ${b.passengers[0].lastName}`.trim()
          : '-',
        createdAt: b.createdAt,
      })),
      walletTransactions: (wallet?.transactions || []).map((t) => ({
        id: t.id,
        type: t.type,
        amount: Number(t.amount),
        balanceAfter: Number(t.balanceAfter),
        reference: t.reference,
        createdAt: t.createdAt,
      })),
    };
  }
}
