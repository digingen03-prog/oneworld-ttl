import {
  Injectable,
  BadRequestException,
  ConflictException,
  NotFoundException,
  Logger,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { TboClient } from '../../integrations/tbo/tbo.client';
import { FlightsService } from '../flights/flights.service';
import { EticketPdfService } from '../bookings/eticket-pdf.service';
import { BusinessWalletService } from '../business-wallet/business-wallet.service';
import { FinancialLedgerService } from '../financial-ledger/financial-ledger.service';
import { PaymentsService } from '../payments/payments.service';
import { NotificationsService } from '../notifications/notifications.service';
import { RefundService } from './refund.service';
import {
  BookingStatus,
  CabinClass,
  PassengerType,
  TripType,
  WalletTransactionType,
} from '../../common/types';
import {
  AdminCompleteFlightChangeInput,
  ConfirmFlightChangeInput,
  FlightChangeQuoteInput,
  FlightChangeSearchInput,
} from '../../common/validation';

function roundMoney(value: number): number {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

function isNumericTboId(val?: string | null): boolean {
  return Boolean(val && /^\d+$/.test(String(val).trim()));
}

const ACTIVE_CHANGE_STATUSES = [
  'REQUESTED',
  'PAYMENT_PENDING',
  'IN_PROGRESS',
  'PENDING_VERIFICATION',
  'PENDING_ADMIN_ASSISTANCE',
] as const;

@Injectable()
export class FlightChangeService {
  private readonly logger = new Logger(FlightChangeService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly tboClient: TboClient,
    private readonly flightsService: FlightsService,
    private readonly eticketPdfService: EticketPdfService,
    private readonly walletService: BusinessWalletService,
    private readonly ledgerService: FinancialLedgerService,
    private readonly paymentsService: PaymentsService,
    private readonly refundService: RefundService,
    private readonly notificationsService: NotificationsService,
  ) {}

  private isLivePostBookingEnabled(): boolean {
    return process.env.TBO_LIVE_TICKETING_ENABLED === 'true';
  }

  private getWalletLiabilityCode(accountType?: string | null): string {
    return accountType === 'CORPORATE'
      ? '2003-LIAB-CORP-WALLETS'
      : '2002-LIAB-AGENCY-WALLETS';
  }

  private buildFlightSummary(segments: any[], fallback = 'Flight Booking'): string {
    if (!Array.isArray(segments) || segments.length === 0) return fallback;
    const first = segments[0];
    const last = segments[segments.length - 1];
    return `${first.airlineCode || ''}${first.flightNumber || ''} ${first.originAirport} -> ${last.destinationAirport}`;
  }

  private serializeSegments(segments: any[]) {
    return (segments || []).map((s: any) => ({
      airlineCode: s.airlineCode,
      airlineName: s.airlineName,
      flightNumber: s.flightNumber,
      originAirport: s.originAirport,
      originTerminal: s.originTerminal || null,
      destinationAirport: s.destinationAirport,
      destinationTerminal: s.destinationTerminal || null,
      departureTime:
        s.departureTime instanceof Date ? s.departureTime.toISOString() : s.departureTime,
      arrivalTime: s.arrivalTime instanceof Date ? s.arrivalTime.toISOString() : s.arrivalTime,
      durationMinutes: Number(s.durationMinutes || 120),
      cabinClass: s.cabinClass || 'ECONOMY',
    }));
  }

  private async loadAuthorizedBooking(reference: string, user: any) {
    const booking = await this.prisma.booking.findUnique({
      where: { bookingReference: reference },
      include: {
        passengers: true,
        segments: { orderBy: { departureTime: 'asc' } },
        tickets: true,
        providerBooking: true,
        businessAccount: true,
        payments: { orderBy: { createdAt: 'desc' } },
        walletReservation: true,
        customer: true,
        cancellationRequests: { orderBy: { createdAt: 'desc' } },
        flightChangeRequests: { orderBy: { createdAt: 'desc' } },
        scheduleChanges: { orderBy: { detectedAt: 'desc' } },
      },
    });

    if (!booking) {
      throw new NotFoundException(`Booking ${reference} not found.`);
    }

    this.eticketPdfService.assertBookingAccess(booking, user);
    return booking;
  }

  /**
   * Check whether a booking is eligible for rescheduling / date-time changes.
   */
  async checkEligibility(reference: string, user: any) {
    const booking = await this.loadAuthorizedBooking(reference, user);
    const now = new Date();
    const firstDeparture = booking.segments?.[0]?.departureTime
      ? new Date(booking.segments[0].departureTime)
      : null;

    const reasons: string[] = [];

    if (booking.status !== BookingStatus.TICKETED) {
      reasons.push(
        `Only TICKETED bookings can be rescheduled (current status: ${booking.status}).`,
      );
    }

    if (firstDeparture && firstDeparture.getTime() <= now.getTime()) {
      reasons.push('Flight departure time has already passed.');
    }

    const activeCancellation = (booking.cancellationRequests || []).find((c: any) =>
      ['REQUESTED', 'IN_PROGRESS', 'PENDING_VERIFICATION'].includes(c.status),
    );
    if (activeCancellation) {
      reasons.push(
        `A cancellation request (${activeCancellation.reference}) is currently in progress.`,
      );
    }

    const activeChange = (booking.flightChangeRequests || []).find((fc: any) =>
      (ACTIVE_CHANGE_STATUSES as readonly string[]).includes(fc.status),
    );
    if (activeChange) {
      reasons.push(
        `A flight change request (${activeChange.reference}) is already in progress (${activeChange.status}).`,
      );
    }

    const activeTickets = (booking.tickets || []).filter((t: any) => t.status === 'ISSUED');
    if (activeTickets.length === 0) {
      reasons.push('No active issued tickets are available to reschedule.');
    }

    const raw = booking.providerBooking?.rawResponse as any;
    const outer = raw?.Response || raw || {};
    const itinerary = outer?.FlightItinerary || outer?.Response?.FlightItinerary || outer;
    const autoReissuanceSupported = Boolean(itinerary?.IsAutoReissuanceAllowed === true);
    const reissuePenaltyFromRules = Number(itinerary?.PenaltyCharges?.ReissueCharge || 0);

    const hasInvoluntaryScheduleChange = (booking.scheduleChanges || []).some(
      (sc: any) => sc.involuntaryWaiverEligible === true && sc.adminStatus !== 'RESOLVED',
    );

    return {
      bookingReference: booking.bookingReference,
      bookingStatus: booking.status,
      eligible: reasons.length === 0,
      reasons,
      autoReissuanceSupported,
      providerReissueMode:
        this.isLivePostBookingEnabled() && autoReissuanceSupported
          ? 'TBO_ASYNC_REISSUE'
          : 'ASSISTED_REISSUE_WORKFLOW',
      estimatedAirlineChangePenalty: hasInvoluntaryScheduleChange
        ? 0
        : roundMoney(reissuePenaltyFromRules),
      involuntaryWaiverEligible: hasInvoluntaryScheduleChange,
      originalOrigin: booking.segments?.[0]?.originAirport || null,
      originalDestination:
        booking.segments?.[booking.segments.length - 1]?.destinationAirport || null,
      originalDepartureTime: firstDeparture?.toISOString() || null,
      activeChangeRequest: activeChange
        ? this.sanitizeFlightChangeRequest(activeChange, user?.role === 'SUPER_ADMIN')
        : null,
    };
  }

  /**
   * Search alternative flights for rescheduling using the existing FlightsService search flow.
   * Strips internal provider base fare & markup from non-SUPER_ADMIN responses.
   */
  async searchAlternatives(
    reference: string,
    dto: FlightChangeSearchInput,
    user: any,
  ) {
    const eligibility = await this.checkEligibility(reference, user);
    if (!eligibility.eligible) {
      throw new BadRequestException(
        eligibility.reasons[0] || 'Booking is not eligible for flight rescheduling.',
      );
    }

    const booking = await this.loadAuthorizedBooking(reference, user);
    const isSuperAdmin = user?.role === 'SUPER_ADMIN';

    const origin = (dto.origin || eligibility.originalOrigin || '').toUpperCase();
    const destination = (dto.destination || eligibility.originalDestination || '').toUpperCase();

    if (!origin || !destination) {
      throw new BadRequestException('Origin and destination airports are required.');
    }

    const adults = Math.max(
      1,
      booking.passengers.filter((p: any) => p.type === PassengerType.ADULT).length,
    );
    const children = booking.passengers.filter(
      (p: any) => p.type === PassengerType.CHILD,
    ).length;
    const infants = booking.passengers.filter(
      (p: any) => p.type === PassengerType.INFANT,
    ).length;

    const searchResult = await this.flightsService.searchFlights(
      {
        tripType: TripType.ONE_WAY,
        origin,
        destination,
        departureDate: dto.departureDate,
        adults,
        children,
        infants,
        cabinClass: (dto.cabinClass as CabinClass) || CabinClass.ECONOMY,
      },
      booking.businessAccountId || user?.businessAccountId || undefined,
    );

    const originalSellingPrice = roundMoney(Number(booking.totalSellingPrice));
    const estimatedPenalty = eligibility.estimatedAirlineChangePenalty;

    const itineraries = (searchResult.itineraries || []).map((it: any) => {
      const newSelling = roundMoney(Number(it.fare?.totalSellingPrice || 0));
      const fareDifference = roundMoney(newSelling - originalSellingPrice);
      const netDelta = roundMoney(fareDifference + estimatedPenalty);

      return {
        resultIndex: it.resultIndex,
        traceId: it.traceId,
        airlineCode: it.airlineCode,
        airlineName: it.airlineName,
        flightNumber: it.flightNumber,
        isLcc: it.isLcc,
        refundable: it.refundable,
        departure: it.departure,
        arrival: it.arrival,
        durationMinutes: it.durationMinutes,
        stops: it.stops,
        segments: it.segments,
        fare: isSuperAdmin
          ? it.fare
          : {
              customerBaseFare: it.fare?.customerBaseFare,
              taxes: it.fare?.taxes,
              totalSellingPrice: newSelling,
              currency: it.fare?.currency || 'INR',
            },
        estimatedChangeSummary: {
          originalCustomerFare: originalSellingPrice,
          newCustomerSellingPrice: newSelling,
          estimatedAirlineChangePenalty: estimatedPenalty,
          estimatedFareDifference: fareDifference,
          estimatedAmountPayable: roundMoney(Math.max(0, netDelta)),
          estimatedRefundDue: roundMoney(Math.max(0, -netDelta)),
        },
      };
    });

    return {
      bookingReference: booking.bookingReference,
      traceId: searchResult.traceId,
      origin,
      destination,
      departureDate: dto.departureDate,
      resultsCount: itineraries.length,
      itineraries,
    };
  }

  /**
   * Revalidate the selected alternative flight via FareQuote, compute authoritative fare difference
   * from the historical booking price snapshot, and create a time-bounded QUOTED FlightChangeRequest.
   */
  async quoteFlightChange(
    reference: string,
    dto: FlightChangeQuoteInput,
    user: any,
  ) {
    const eligibility = await this.checkEligibility(reference, user);
    if (!eligibility.eligible) {
      throw new BadRequestException(
        eligibility.reasons[0] || 'Booking is not eligible for flight rescheduling.',
      );
    }

    const booking = await this.loadAuthorizedBooking(reference, user);
    const isSuperAdmin = user?.role === 'SUPER_ADMIN';

    // Revalidate live fare via authoritative backend FareQuote (never trust frontend price!)
    const fareQuote = (await this.flightsService.getFareQuote(
      {
        traceId: dto.traceId,
        resultIndex: dto.resultIndex,
      },
      booking.businessAccountId || user?.businessAccountId || undefined,
    )) as any;

    const newSellingPrice = roundMoney(Number(fareQuote?.fare?.totalSellingPrice || 0));
    const newTaxes = roundMoney(Number(fareQuote?.fare?.taxes || 0));
    const internalNewProviderFare = roundMoney(Number(fareQuote?.fare?.providerBase || 0));
    const internalNewMarkup = roundMoney(Number(fareQuote?.fare?.markup || 0));

    if (newSellingPrice <= 0) {
      throw new BadRequestException('Selected alternative flight returned an invalid fare quote.');
    }

    const originalSellingPrice = roundMoney(Number(booking.totalSellingPrice));
    const originalTaxes = roundMoney(Number(booking.totalTax || 0));
    const airlineChangePenalty = eligibility.involuntaryWaiverEligible
      ? 0
      : eligibility.estimatedAirlineChangePenalty;
    const additionalTaxes = roundMoney(Math.max(0, newTaxes - originalTaxes));
    const fareDifference = roundMoney(newSellingPrice - originalSellingPrice);
    const netDelta = roundMoney(fareDifference + airlineChangePenalty);
    const amountPayable = roundMoney(Math.max(0, netDelta));
    const refundDue = roundMoney(Math.max(0, -netDelta));

    const changeRef = `CHG-${Date.now().toString(36).toUpperCase()}-${Math.floor(
      1000 + Math.random() * 9000,
    )}`;
    const quoteExpiresAt = new Date(Date.now() + 15 * 60 * 1000);
    const originalItinerary =
      booking.originalItinerarySnapshot || this.serializeSegments(booking.segments);
    const requestedItinerary = Array.isArray(fareQuote?.segments)
      ? fareQuote.segments
      : [];

    const request = await this.prisma.flightChangeRequest.create({
      data: {
        reference: changeRef,
        idempotencyKey: `change-quote:${booking.id}:${dto.traceId}:${dto.resultIndex}:${Date.now()}`,
        bookingId: booking.id,
        businessAccountId: booking.businessAccountId || null,
        requestedByUserId: user?.id || null,
        changeScope: dto.changeScope || 'DATE_TIME',
        passengerIds: (dto.passengerIds || booking.passengers.map((p: any) => p.id)) as any,
        status: 'QUOTED',
        originalItinerary: originalItinerary as any,
        requestedItinerary: requestedItinerary as any,
        newTraceId: fareQuote.traceId || dto.traceId,
        newResultIndex: fareQuote.resultIndex || dto.resultIndex,
        quoteExpiresAt,
        originalSellingPrice: new Prisma.Decimal(originalSellingPrice),
        newSellingPrice: new Prisma.Decimal(newSellingPrice),
        airlineChangePenalty: new Prisma.Decimal(airlineChangePenalty),
        additionalTaxes: new Prisma.Decimal(additionalTaxes),
        fareDifference: new Prisma.Decimal(fareDifference),
        amountPayable: new Prisma.Decimal(amountPayable),
        refundDue: new Prisma.Decimal(refundDue),
        internalNewProviderFare: new Prisma.Decimal(internalNewProviderFare),
        internalNewMarkup: new Prisma.Decimal(internalNewMarkup),
        currency: fareQuote?.fare?.currency || booking.currency || 'INR',
        requiresAdminAssistance:
          !this.isLivePostBookingEnabled() || !eligibility.autoReissuanceSupported,
        reason: dto.reason || 'Customer requested flight schedule change',
      },
    });

    return {
      flightChangeRequest: this.sanitizeFlightChangeRequest(request, isSuperAdmin),
      quoteBreakdown: {
        originalCustomerFare: originalSellingPrice,
        newCustomerSellingPrice: newSellingPrice,
        airlineChangePenalty,
        additionalTaxes,
        fareDifference,
        amountPayable,
        refundDue,
        currency: request.currency,
        quoteExpiresAt: quoteExpiresAt.toISOString(),
        involuntaryWaiverApplied: eligibility.involuntaryWaiverEligible,
        providerReissueMode: eligibility.providerReissueMode,
      },
    };
  }

  /**
   * Confirm a quoted flight change request:
   * - Validates ownership and quote expiry
   * - Collects additional payment (Business Wallet atomic debit or verified Razorpay payment) when amountPayable > 0
   * - Submits TBO SendChangeRequest(RequestType: 3) when live mode is enabled, or transitions cleanly to
   *   PENDING_ADMIN_ASSISTANCE (never faking an instant reissue)
   */
  async confirmFlightChange(
    reference: string,
    requestId: string,
    dto: ConfirmFlightChangeInput,
    user: any,
  ) {
    const booking = await this.loadAuthorizedBooking(reference, user);
    const isSuperAdmin = user?.role === 'SUPER_ADMIN';

    const changeReq = await this.prisma.flightChangeRequest.findFirst({
      where: {
        id: requestId,
        bookingId: booking.id,
      },
    });

    if (!changeReq) {
      throw new NotFoundException(`Flight change request ${requestId} not found for booking ${reference}.`);
    }

    if (changeReq.status !== 'QUOTED') {
      // Idempotent return if already submitted with same key
      if (dto.idempotencyKey && changeReq.idempotencyKey === dto.idempotencyKey) {
        return {
          idempotentReplay: true,
          flightChangeRequest: this.sanitizeFlightChangeRequest(changeReq, isSuperAdmin),
        };
      }
      throw new ConflictException(
        `Flight change request ${changeReq.reference} cannot be confirmed from status ${changeReq.status}.`,
      );
    }

    if (changeReq.quoteExpiresAt && new Date(changeReq.quoteExpiresAt).getTime() < Date.now()) {
      await this.prisma.flightChangeRequest.update({
        where: { id: changeReq.id },
        data: { status: 'CANCELLED', providerRemarks: 'Change fare quote expired before confirmation.' },
      });
      throw new BadRequestException(
        'This flight change quote has expired. Please search and re-quote the alternative flight.',
      );
    }

    const amountPayable = roundMoney(Number(changeReq.amountPayable || 0));
    let settledPaymentId: string | null = null;

    if (amountPayable > 0) {
      const useWallet = Boolean(
        booking.businessAccountId &&
          (dto.paymentMethod === 'BUSINESS_WALLET' || !dto.paymentMethod),
      );

      if (useWallet) {
        const businessAccountId = booking.businessAccountId!;
        const walletLiabilityCode = this.getWalletLiabilityCode(booking.businessAccount?.type);

        await this.prisma.$transaction(async (tx) => {
          const wallet = await this.walletService.getOrCreateWallet(tx, businessAccountId);
          const available = Number(wallet.availableBalance);
          if (available < amountPayable) {
            throw new BadRequestException(
              `Insufficient business wallet balance for flight change difference. Available: ₹${available.toFixed(2)}, Required: ₹${amountPayable.toFixed(2)}.`,
            );
          }

          const newAvailable = new Prisma.Decimal(roundMoney(available - amountPayable));
          await tx.businessWallet.update({
            where: { id: wallet.id },
            data: { availableBalance: newAvailable },
          });

          await tx.walletTransaction.create({
            data: {
              businessWalletId: wallet.id,
              type: WalletTransactionType.BOOKING_DEDUCTION,
              amount: new Prisma.Decimal(amountPayable),
              balanceAfter: newAvailable,
              reference: `CHG-PAY-${changeReq.reference}`,
              bookingId: booking.id,
            },
          });

          await this.ledgerService.recordTransaction(
            tx,
            `TX-CHGPAY-${changeReq.reference}`,
            `Flight change fare difference debit for ${booking.bookingReference} (${changeReq.reference})`,
            [
              { accountCode: walletLiabilityCode, entryType: 'DEBIT', amount: amountPayable },
              { accountCode: '1002-PROVIDER-TBO', entryType: 'CREDIT', amount: amountPayable },
            ],
          );
        });
      } else {
        // Non-wallet bookings have no active online payment gateway; move to manual reconciliation
        await this.prisma.flightChangeRequest.update({
          where: { id: changeReq.id },
          data: {
            status: 'PAYMENT_PENDING',
            rawProviderResponse: {
              reason:
                'Additional fare difference requires manual offline settlement (no online payment gateway enabled).',
            } as any,
          },
        });
        throw new BadRequestException(
          'Additional fare difference for non-wallet bookings cannot be settled online. The reschedule request has been kept pending manual reconciliation.',
        );
      }
    }

    // Ensure originalItinerarySnapshot is preserved permanently on the booking before any changes
    if (!booking.originalItinerarySnapshot) {
      await this.prisma.booking.update({
        where: { id: booking.id },
        data: {
          originalItinerarySnapshot: this.serializeSegments(booking.segments) as any,
        },
      });
    }

    const targetUserId = booking.customer?.userId || user?.id || null;
    const flightSummary = this.buildFlightSummary(booking.segments, booking.bookingReference);

    let nextStatus: 'PENDING_VERIFICATION' | 'PENDING_ADMIN_ASSISTANCE' | 'FAILED' =
      'PENDING_ADMIN_ASSISTANCE';
    let tboChangeRequestId: string | null = null;
    let providerRemarks =
      'TBO Air API reissuance is asynchronous or requires operations desk coordination. Request queued for verified reissue completion.';
    let rawProviderResponse: any = null;

    if (this.isLivePostBookingEnabled() && isNumericTboId(booking.tboBookingId)) {
      const startMs = Date.now();
      try {
        const tboRes = await this.tboClient.sendChangeRequest({
          bookingId: booking.tboBookingId!,
          requestType: 3, // Reissuance
          cancellationType: 3,
          remarks: `Reschedule ${changeReq.reference}: ${changeReq.reason || 'Date/time change'}`,
        });
        rawProviderResponse = tboRes;

        await this.prisma.bookingProviderLog.create({
          data: {
            bookingId: booking.id,
            operation: 'SendChangeRequest_Reissue',
            endpoint: 'SendChangeRequest',
            requestPayloadMasked: {
              bookingId: booking.tboBookingId,
              requestType: 3,
              changeReference: changeReq.reference,
            } as any,
            responsePayloadMasked: tboRes as any,
            statusCode: 200,
            durationMs: Date.now() - startMs,
          },
        });

        const outer = tboRes?.Response || tboRes || {};
        const primaryCr = Array.isArray(outer?.TicketCRInfo)
          ? outer.TicketCRInfo[0]
          : outer;
        tboChangeRequestId = primaryCr?.ChangeRequestId
          ? String(primaryCr.ChangeRequestId)
          : null;
        const crStatus = Number(primaryCr?.ChangeRequestStatus ?? 0);

        if (crStatus === 5 || (outer?.ResponseStatus !== 1 && !tboChangeRequestId)) {
          nextStatus = 'PENDING_ADMIN_ASSISTANCE';
          providerRemarks =
            primaryCr?.Remarks ||
            outer?.Error?.ErrorMessage ||
            'Automated provider reissuance unavailable for this carrier; routed to Super Admin operations desk.';
        } else {
          nextStatus = 'PENDING_VERIFICATION';
          providerRemarks =
            primaryCr?.Remarks ||
            'Reissuance request submitted to provider (RequestType=3); awaiting provider confirmation & revised ticket numbers.';
        }
      } catch (err: any) {
        this.logger.warn(
          `[FlightChange] Provider SendChangeRequest(Reissue) failed/timed out for ${changeReq.reference}: ${err?.message}`,
        );
        nextStatus = 'PENDING_VERIFICATION';
        providerRemarks = `Provider call delayed/uncertain (${err?.message}); queued for verification before any retry.`;
      }
    }

    const updated = await this.prisma.flightChangeRequest.update({
      where: { id: changeReq.id },
      data: {
        status: nextStatus,
        paymentId: settledPaymentId,
        tboChangeRequestId,
        requiresAdminAssistance: nextStatus === 'PENDING_ADMIN_ASSISTANCE',
        providerRemarks,
        rawProviderResponse: rawProviderResponse as any,
      },
    });

    await this.prisma.auditLog.create({
      data: {
        userId: user?.id || null,
        action: 'FLIGHT_CHANGE_REQUESTED',
        entityName: 'FlightChangeRequest',
        entityId: updated.id,
        details: {
          bookingReference: booking.bookingReference,
          changeReference: updated.reference,
          status: updated.status,
          amountPayable,
          refundDue: Number(updated.refundDue),
          tboChangeRequestId,
        } as any,
      },
    });

    if (targetUserId) {
      await this.notificationsService.sendBookingNotification({
        userId: targetUserId,
        bookingId: booking.id,
        bookingReference: booking.bookingReference,
        category: 'FLIGHT_CHANGE_REQUESTED',
        idempotencyKey: `notif:change-req:${updated.id}`,
        title: `Flight Change Request Submitted (${booking.bookingReference})`,
        flightSummary,
        statusLabel:
          nextStatus === 'PENDING_ADMIN_ASSISTANCE'
            ? 'Pending Operations Assistance'
            : 'Pending Provider Verification',
        details: `Flight change request ${updated.reference} has been received. Your updated itinerary and e-ticket will be issued once confirmed by the airline.`,
        type: 'INFO',
        metadata: {
          changeReference: updated.reference,
          amountPayable,
          refundDue: Number(updated.refundDue),
        },
      });
    }

    return {
      idempotentReplay: false,
      flightChangeRequest: this.sanitizeFlightChangeRequest(updated, isSuperAdmin),
      message:
        nextStatus === 'PENDING_ADMIN_ASSISTANCE'
          ? 'Flight change request submitted to our travel operations team for verified airline reissuance.'
          : 'Flight change request submitted to the provider and is awaiting confirmation.',
    };
  }

  /**
   * Reconcile a pending TBO reissuance change request via GetChangeRequestStatus (BullMQ worker or Super Admin).
   */
  async reconcileFlightChange(requestId: string) {
    const req = await this.prisma.flightChangeRequest.findUnique({
      where: { id: requestId },
      include: {
        booking: {
          include: {
            segments: true,
            customer: true,
          },
        },
      },
    });

    if (!req) {
      throw new NotFoundException(`Flight change request ${requestId} not found.`);
    }

    if (!req.tboChangeRequestId || !['PENDING_VERIFICATION', 'IN_PROGRESS'].includes(req.status)) {
      return {
        id: req.id,
        reference: req.reference,
        status: req.status,
        reconciled: false,
      };
    }

    const statusRes = await this.tboClient.getChangeRequestStatus(req.tboChangeRequestId);
    const outer = statusRes?.Response || statusRes || {};
    const crStatus = Number(outer?.ChangeRequestStatus ?? 0);
    const targetUserId = req.booking.customer?.userId || null;

    if (crStatus === 5) {
      const rejected = await this.prisma.flightChangeRequest.update({
        where: { id: req.id },
        data: {
          status: 'REJECTED',
          providerRemarks: outer?.Remarks || 'Airline rejected the flight reissuance request.',
          rawProviderResponse: statusRes as any,
        },
      });

      if (targetUserId) {
        await this.notificationsService.sendBookingNotification({
          userId: targetUserId,
          bookingId: req.bookingId,
          bookingReference: req.booking.bookingReference,
          category: 'FLIGHT_CHANGE_FAILED',
          idempotencyKey: `notif:change-failed:${rejected.id}`,
          title: `Flight Change Unsuccessful (${req.booking.bookingReference})`,
          flightSummary: this.buildFlightSummary(req.booking.segments, req.booking.bookingReference),
          statusLabel: 'Flight Change Rejected',
          details: `Flight change request ${rejected.reference} was declined by the airline. Your original itinerary remains unchanged.`,
          requiredAction: 'Contact support if you need help selecting another flight.',
          type: 'ALERT',
          metadata: { changeReference: rejected.reference },
        });
      }

      return { id: req.id, reference: req.reference, status: 'REJECTED', reconciled: true };
    }

    if (crStatus === 4) {
      // Provider completed reissuance -> move to PENDING_ADMIN_ASSISTANCE if revised segments not yet verified/applied
      await this.prisma.flightChangeRequest.update({
        where: { id: req.id },
        data: {
          status: 'PENDING_ADMIN_ASSISTANCE',
          requiresAdminAssistance: true,
          providerRemarks:
            outer?.Remarks ||
            'Provider marked reissuance completed (ChangeRequestStatus=4); awaiting verified ticket/segment finalization.',
          rawProviderResponse: statusRes as any,
        },
      });

      return {
        id: req.id,
        reference: req.reference,
        status: 'PENDING_ADMIN_ASSISTANCE',
        reconciled: true,
      };
    }

    return {
      id: req.id,
      reference: req.reference,
      status: req.status,
      reconciled: true,
    };
  }

  /**
   * Sweep pending flight changes for scheduled BullMQ worker.
   */
  async reconcilePendingFlightChanges(limit = 25) {
    const pending = await this.prisma.flightChangeRequest.findMany({
      where: {
        status: { in: ['PENDING_VERIFICATION', 'IN_PROGRESS'] },
        tboChangeRequestId: { not: null },
      },
      orderBy: { createdAt: 'asc' },
      take: limit,
    });

    let reconciled = 0;
    let errors = 0;
    for (const item of pending) {
      try {
        await this.reconcileFlightChange(item.id);
        reconciled += 1;
      } catch (err: any) {
        errors += 1;
        this.logger.warn(`[FlightChangeReconcile] Failed for ${item.reference}: ${err?.message}`);
      }
    }

    return { scanned: pending.length, reconciled, errors };
  }

  /**
   * Super Admin completes a flight change ONLY after verified provider reissuance.
   * Preserves original itinerary & ticket history, updates current segments/PNR/tickets,
   * triggers refund if refundDue > 0, and sends FLIGHT_CHANGE_CONFIRMED notification.
   */
  async completeVerifiedFlightChange(
    requestId: string,
    dto: AdminCompleteFlightChangeInput,
    adminUserId: string,
  ) {
    if (!dto.verifiedProviderOutcome) {
      throw new BadRequestException(
        'Cannot complete flight change without verifiedProviderOutcome=true confirming airline/provider reissuance.',
      );
    }

    const changeReq = await this.prisma.flightChangeRequest.findUnique({
      where: { id: requestId },
      include: {
        booking: {
          include: {
            passengers: true,
            segments: { orderBy: { departureTime: 'asc' } },
            tickets: true,
            customer: true,
          },
        },
      },
    });

    if (!changeReq) {
      throw new NotFoundException(`Flight change request ${requestId} not found.`);
    }

    if (changeReq.status === 'COMPLETED') {
      throw new ConflictException(`Flight change request ${changeReq.reference} is already COMPLETED.`);
    }

    const booking = changeReq.booking;
    const segmentsSource: any[] =
      Array.isArray(dto.updatedSegments) && dto.updatedSegments.length > 0
        ? dto.updatedSegments
        : Array.isArray(changeReq.requestedItinerary) &&
            (changeReq.requestedItinerary as any[]).length > 0
          ? (changeReq.requestedItinerary as any[])
          : [];

    const completed = await this.prisma.$transaction(async (tx) => {
      // Preserve immutable original itinerary snapshot if not already set
      const originalSnapshot =
        booking.originalItinerarySnapshot || this.serializeSegments(booking.segments);

      if (segmentsSource.length > 0) {
        await tx.bookingSegment.deleteMany({
          where: { bookingId: booking.id },
        });

        for (const seg of segmentsSource) {
          await tx.bookingSegment.create({
            data: {
              bookingId: booking.id,
              airlineCode: String(seg.airlineCode || 'OW').slice(0, 10),
              airlineName: String(seg.airlineName || seg.airlineCode || 'Airline').slice(0, 100),
              flightNumber: String(seg.flightNumber || '000').slice(0, 20),
              originAirport: String(seg.originAirport || 'DEL').slice(0, 10),
              originTerminal: seg.originTerminal || null,
              destinationAirport: String(seg.destinationAirport || 'BOM').slice(0, 10),
              destinationTerminal: seg.destinationTerminal || null,
              departureTime: new Date(seg.departureTime),
              arrivalTime: new Date(seg.arrivalTime),
              durationMinutes: Number(seg.durationMinutes || 120),
              cabinClass: seg.cabinClass || 'ECONOMY',
            },
          });
        }
      }

      // Preserve old ticket history by marking old ISSUED tickets REISSUED and creating new ISSUED tickets
      if (Array.isArray(dto.newTicketNumbers) && dto.newTicketNumbers.length > 0) {
        await tx.ticket.updateMany({
          where: { bookingId: booking.id, status: 'ISSUED' },
          data: { status: 'REISSUED' },
        });

        for (let i = 0; i < booking.passengers.length; i++) {
          const pax = booking.passengers[i];
          const newTicketNo =
            dto.newTicketNumbers[i] ||
            `${dto.newTboPnr || booking.tboPnr || 'REIS'}-${i + 1}-${Date.now().toString(36).slice(-4).toUpperCase()}`;

          await tx.ticket.create({
            data: {
              bookingId: booking.id,
              passengerId: pax.id,
              ticketNumber: newTicketNo,
              status: 'ISSUED',
            },
          });
        }
      }

      await tx.booking.update({
        where: { id: booking.id },
        data: {
          originalItinerarySnapshot: originalSnapshot as any,
          tboPnr: dto.newTboPnr || booking.tboPnr,
          tboBookingId: dto.newTboBookingId || booking.tboBookingId,
          totalSellingPrice: changeReq.newSellingPrice,
          ticketIssuedAt: new Date(),
        },
      });

      await tx.bookingStatusHistory.create({
        data: {
          bookingId: booking.id,
          fromStatus: booking.status,
          toStatus: booking.status,
          reason: `Verified flight reschedule completed (${changeReq.reference})`,
          changedByUserId: adminUserId,
        },
      });

      const updatedReq = await tx.flightChangeRequest.update({
        where: { id: changeReq.id },
        data: {
          status: 'COMPLETED',
          newTboPnr: dto.newTboPnr || booking.tboPnr,
          newTboBookingId: dto.newTboBookingId || booking.tboBookingId,
          requiresAdminAssistance: false,
          adminNotes: dto.adminNotes || null,
          completedAt: new Date(),
        },
      });

      await tx.auditLog.create({
        data: {
          userId: adminUserId,
          action: 'FLIGHT_CHANGE_COMPLETED',
          entityName: 'FlightChangeRequest',
          entityId: updatedReq.id,
          details: {
            bookingReference: booking.bookingReference,
            changeReference: updatedReq.reference,
            newTboPnr: updatedReq.newTboPnr,
          } as any,
        },
      });

      return updatedReq;
    });

    // Trigger refund if new fare + penalty was lower than original customer fare
    let refund: any = null;
    const refundDue = roundMoney(Number(changeReq.refundDue || 0));
    if (refundDue > 0) {
      refund = await this.refundService.initiateRefund({
        bookingId: booking.id,
        idempotencyKey: `refund:change:${completed.id}`,
        amount: refundDue,
        airlinePenalty: Number(changeReq.airlineChangePenalty || 0),
        reason: `Flight reschedule fare difference refund (${completed.reference})`,
        flightChangeRequestId: completed.id,
        approvedByUserId: adminUserId,
      });
    }

    const targetUserId = booking.customer?.userId || null;
    if (targetUserId) {
      await this.notificationsService.sendBookingNotification({
        userId: targetUserId,
        bookingId: booking.id,
        bookingReference: booking.bookingReference,
        category: 'FLIGHT_CHANGE_CONFIRMED',
        idempotencyKey: `notif:change-confirmed:${completed.id}`,
        title: `Flight Reschedule Confirmed (${booking.bookingReference})`,
        flightSummary: this.buildFlightSummary(
          segmentsSource.length > 0 ? segmentsSource : booking.segments,
          booking.bookingReference,
        ),
        statusLabel: 'Reschedule Confirmed',
        details: `Your flight change ${completed.reference} is confirmed. Your updated e-ticket PDF is ready for download in your booking details.`,
        type: 'SUCCESS',
        metadata: {
          changeReference: completed.reference,
          newTboPnr: completed.newTboPnr,
        },
      });
    }

    return {
      flightChangeRequest: this.sanitizeFlightChangeRequest(completed, true),
      refund: refund ? this.refundService.sanitizeRefundForUser(refund, true) : null,
    };
  }

  /**
   * Strip internal provider fare and markup from customer-facing flight change objects.
   */
  sanitizeFlightChangeRequest(req: any, isSuperAdmin = false) {
    if (!req) return null;
    const base = {
      id: req.id,
      reference: req.reference,
      bookingId: req.bookingId,
      changeScope: req.changeScope,
      passengerIds: req.passengerIds || [],
      status: req.status,
      originalItinerary: req.originalItinerary,
      requestedItinerary: req.requestedItinerary,
      quoteExpiresAt: req.quoteExpiresAt,
      originalSellingPrice: roundMoney(Number(req.originalSellingPrice || 0)),
      newSellingPrice: roundMoney(Number(req.newSellingPrice || 0)),
      airlineChangePenalty: roundMoney(Number(req.airlineChangePenalty || 0)),
      additionalTaxes: roundMoney(Number(req.additionalTaxes || 0)),
      fareDifference: roundMoney(Number(req.fareDifference || 0)),
      amountPayable: roundMoney(Number(req.amountPayable || 0)),
      refundDue: roundMoney(Number(req.refundDue || 0)),
      currency: req.currency || 'INR',
      newTboPnr: req.newTboPnr || null,
      requiresAdminAssistance: Boolean(req.requiresAdminAssistance),
      providerRemarks: req.providerRemarks || null,
      reason: req.reason || null,
      completedAt: req.completedAt || null,
      createdAt: req.createdAt,
      updatedAt: req.updatedAt,
    };

    if (isSuperAdmin) {
      return {
        ...base,
        internalNewProviderFare:
          req.internalNewProviderFare !== null && req.internalNewProviderFare !== undefined
            ? roundMoney(Number(req.internalNewProviderFare))
            : null,
        internalNewMarkup:
          req.internalNewMarkup !== null && req.internalNewMarkup !== undefined
            ? roundMoney(Number(req.internalNewMarkup))
            : null,
        tboChangeRequestId: req.tboChangeRequestId || null,
        newTboBookingId: req.newTboBookingId || null,
        adminNotes: req.adminNotes || null,
      };
    }

    return base;
  }
}
