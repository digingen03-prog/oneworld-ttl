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
import { EticketPdfService } from '../bookings/eticket-pdf.service';
import { NotificationsService } from '../notifications/notifications.service';
import { RefundService } from './refund.service';
import { BookingStatus } from '../../common/types';
import {
  CancellationQuoteInput,
  ConfirmCancellationInput,
} from '../../common/validation';

function roundMoney(value: number): number {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

function isNumericTboId(val?: string | null): boolean {
  return Boolean(val && /^\d+$/.test(String(val).trim()));
}

const ACTIVE_CANCELLATION_STATUSES = [
  'REQUESTED',
  'IN_PROGRESS',
  'PENDING_VERIFICATION',
] as const;

@Injectable()
export class CancellationService {
  private readonly logger = new Logger(CancellationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly tboClient: TboClient,
    private readonly eticketPdfService: EticketPdfService,
    private readonly refundService: RefundService,
    private readonly notificationsService: NotificationsService,
  ) {}

  private isLivePostBookingEnabled(): boolean {
    return process.env.TBO_LIVE_TICKETING_ENABLED === 'true';
  }

  private buildFlightSummary(booking: any): string {
    const segs = Array.isArray(booking?.segments) ? booking.segments : [];
    if (segs.length === 0) return booking?.bookingReference || 'Flight Booking';
    const first = segs[0];
    const last = segs[segs.length - 1];
    return `${first.airlineCode || ''}${first.flightNumber || ''} ${first.originAirport} -> ${last.destinationAirport}`;
  }

  private async loadAuthorizedBooking(reference: string, user: any) {
    const booking = await this.prisma.booking.findUnique({
      where: { bookingReference: reference },
      include: {
        passengers: true,
        segments: { orderBy: { departureTime: 'asc' } },
        tickets: true,
        priceBreakdown: true,
        providerBooking: true,
        businessAccount: true,
        payments: { orderBy: { createdAt: 'desc' } },
        walletReservation: true,
        customer: true,
        cancellationRequests: { orderBy: { createdAt: 'desc' } },
        scheduleChanges: { orderBy: { detectedAt: 'desc' } },
        refunds: { orderBy: { createdAt: 'desc' } },
      },
    });

    if (!booking) {
      throw new NotFoundException(`Booking ${reference} not found.`);
    }

    this.eticketPdfService.assertBookingAccess(booking, user);
    return booking;
  }

  /**
   * Extract airline cancellation rules and capabilities from stored provider itinerary (never invented).
   */
  private extractProviderRules(booking: any) {
    const raw = booking?.providerBooking?.rawResponse as any;
    const outer = raw?.Response || raw || {};
    const itinerary = outer?.FlightItinerary || outer?.Response?.FlightItinerary || outer;

    const isNonRefundable = Boolean(itinerary?.NonRefundable === true);
    const isPartialVoidAllowed = Boolean(itinerary?.IsPartialVoidAllowed === true);
    const isAutoReissuanceAllowed = Boolean(itinerary?.IsAutoReissuanceAllowed === true);

    const fareRulesArr: any[] = Array.isArray(itinerary?.FareRules) ? itinerary.FareRules : [];
    const fareRulesText = fareRulesArr
      .map((r: any) =>
        [r?.Origin && r?.Destination ? `${r.Origin}-${r.Destination}` : null, r?.FareRuleDetail]
          .filter(Boolean)
          .join(': '),
      )
      .filter(Boolean)
      .join('\n')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    const penaltyCharges = itinerary?.PenaltyCharges || null;

    return {
      isNonRefundable,
      isPartialVoidAllowed,
      isAutoReissuanceAllowed,
      fareRulesSummary:
        fareRulesText.slice(0, 1200) ||
        (isNonRefundable
          ? 'Fare marked non-refundable by airline; only statutory refundable taxes may apply unless waived due to airline disruption.'
          : 'Standard airline fare rules apply. Exact penalty is determined by airline/provider cancellation rules.'),
      penaltyCharges,
    };
  }

  /**
   * Check whether a booking is eligible for full or partial cancellation.
   */
  async checkEligibility(reference: string, user: any) {
    const booking = await this.loadAuthorizedBooking(reference, user);
    const now = new Date();
    const firstDeparture = booking.segments?.[0]?.departureTime
      ? new Date(booking.segments[0].departureTime)
      : null;

    const reasons: string[] = [];
    const allowedStatuses: string[] = [BookingStatus.TICKETED, BookingStatus.BOOKED];

    if (booking.status === BookingStatus.CANCELLED) {
      reasons.push('This booking has already been cancelled.');
    } else if (!allowedStatuses.includes(booking.status)) {
      reasons.push(
        `Bookings in status ${booking.status} are not eligible for cancellation.`,
      );
    }

    if (firstDeparture && firstDeparture.getTime() <= now.getTime()) {
      reasons.push('Flight departure time has already passed.');
    }

    const activeRequest = (booking.cancellationRequests || []).find((req: any) =>
      (ACTIVE_CANCELLATION_STATUSES as readonly string[]).includes(req.status),
    );
    if (activeRequest) {
      reasons.push(
        `Cancellation request ${activeRequest.reference} is already in progress (${activeRequest.status}).`,
      );
    }

    const activeTickets = (booking.tickets || []).filter(
      (t: any) => t.status !== 'CANCELLED' && t.status !== 'VOID',
    );
    if (booking.status === BookingStatus.TICKETED && activeTickets.length === 0) {
      reasons.push('No active issued tickets remain on this booking.');
    }

    if (!booking.tboPnr && !booking.tboBookingId) {
      reasons.push('Provider PNR or Booking reference is missing.');
    }

    const rules = this.extractProviderRules(booking);
    const activeAirlineCancellation = (booking.scheduleChanges || []).find(
      (sc: any) =>
        sc.changeType === 'AIRLINE_CANCELLATION' && sc.involuntaryWaiverEligible === true,
    );

    const hasDistinctProviderTicketIds =
      activeTickets.length > 1 && activeTickets.every((t: any) => Boolean(t.providerTicketId));

    // Only permit partial cancellation when provider explicitly flags IsPartialVoidAllowed or has distinct passenger ticket IDs for multi-pax
    const partialCancellationAllowed =
      reasons.length === 0 &&
      booking.passengers.length > 1 &&
      (rules.isPartialVoidAllowed || hasDistinctProviderTicketIds);

    const eligible = reasons.length === 0;

    return {
      bookingReference: booking.bookingReference,
      bookingStatus: booking.status,
      tboPnr: booking.tboPnr,
      eligible,
      reasons,
      fullCancellationAllowed: eligible,
      partialCancellationAllowed,
      isNonRefundable: rules.isNonRefundable,
      involuntaryWaiverEligible: Boolean(activeAirlineCancellation),
      airlineRulesSummary: rules.fareRulesSummary,
      departureTime: firstDeparture?.toISOString() || null,
      liveProviderCancellationEnabled: this.isLivePostBookingEnabled(),
      activeCancellationRequest: activeRequest
        ? this.sanitizeCancellationRequest(activeRequest, user?.role === 'SUPER_ADMIN')
        : null,
      passengers: booking.passengers.map((p: any) => {
        const ticket = (booking.tickets || []).find((t: any) => t.passengerId === p.id);
        return {
          id: p.id,
          name: `${p.title} ${p.firstName} ${p.lastName}`.trim(),
          type: p.type,
          ticketNumber: ticket?.ticketNumber || null,
          ticketStatus: ticket?.status || null,
          cancellable: eligible && (!ticket || ticket.status === 'ISSUED'),
        };
      }),
    };
  }

  /**
   * Generate a customer-safe cancellation quotation using historical booking selling prices
   * and live TBO GetCancellationCharges when available.
   * NEVER uses current markup rules and NEVER exposes providerBaseFare or platformMarkup to customers.
   */
  async getCancellationQuote(
    reference: string,
    dto: CancellationQuoteInput,
    user: any,
  ) {
    const eligibility = await this.checkEligibility(reference, user);
    if (!eligibility.eligible) {
      throw new BadRequestException(
        eligibility.reasons[0] || 'Booking is not eligible for cancellation.',
      );
    }

    const booking = await this.loadAuthorizedBooking(reference, user);
    const isSuperAdmin = user?.role === 'SUPER_ADMIN';

    const activePassengers = booking.passengers.filter((p: any) => {
      const ticket = (booking.tickets || []).find((t: any) => t.passengerId === p.id);
      return !ticket || ticket.status === 'ISSUED';
    });

    const requestedIds = Array.isArray(dto.passengerIds) && dto.passengerIds.length > 0
      ? Array.from(new Set(dto.passengerIds))
      : activePassengers.map((p: any) => p.id);

    const selectedPassengers = activePassengers.filter((p: any) =>
      requestedIds.includes(p.id),
    );
    if (selectedPassengers.length !== requestedIds.length || selectedPassengers.length === 0) {
      throw new BadRequestException(
        'One or more selected passengers are invalid or already cancelled.',
      );
    }

    const isPartial = selectedPassengers.length < activePassengers.length;
    if (isPartial && !eligibility.partialCancellationAllowed) {
      throw new BadRequestException(
        'Partial passenger cancellation is not permitted for this airline/ticket. Please cancel the full booking.',
      );
    }

    // Historical pricing snapshot (NEVER recalculate from current PricingRules)
    const totalPassengersCount = Math.max(1, booking.passengers.length);
    const proportion = selectedPassengers.length / totalPassengersCount;
    const originalSellingPrice = roundMoney(
      Number(booking.totalSellingPrice) * proportion,
    );
    const historicalTaxes = roundMoney(Number(booking.totalTax || 0) * proportion);
    const historicalBaseSelling = roundMoney(
      Math.max(0, originalSellingPrice - historicalTaxes),
    );

    const involuntaryWaiverApplied =
      dto.cancellationType === 'AIRLINE_CANCELLED' && eligibility.involuntaryWaiverEligible;

    let airlineCancellationPenalty = 0;
    let providerCancellationCharges = 0;
    let platformCharges = 0;
    let quoteSource: 'TBO_LIVE_CHARGES' | 'HISTORICAL_POLICY_ESTIMATE' | 'INVOLUNTARY_WAIVER' =
      'HISTORICAL_POLICY_ESTIMATE';
    let providerRemarks: string | null = null;
    let internalProviderRefundEstimate: number | null = null;

    if (involuntaryWaiverApplied) {
      // Involuntary airline cancellation waiver: do NOT automatically deduct voluntary penalties
      airlineCancellationPenalty = 0;
      providerCancellationCharges = 0;
      platformCharges = 0;
      quoteSource = 'INVOLUNTARY_WAIVER';
      providerRemarks =
        'Airline-initiated cancellation waiver applied. Voluntary airline cancellation penalties are not charged.';
    } else if (isNumericTboId(booking.tboBookingId)) {
      try {
        const tboChargeRes = await this.tboClient.getCancellationCharges({
          bookingId: booking.tboBookingId!,
          requestType: isPartial ? 2 : 1,
          bookingMode: 5,
        });
        const resp = tboChargeRes?.Response || tboChargeRes;
        if (resp?.ResponseStatus === 1) {
          const rawPenalty = Number(resp?.CancellationCharge || 0);
          const rawRefund = Number(resp?.RefundAmount || 0);
          airlineCancellationPenalty = roundMoney(Math.max(0, rawPenalty * (isPartial ? proportion : 1)));
          internalProviderRefundEstimate = roundMoney(Math.max(0, rawRefund));
          providerRemarks = resp?.Remarks || null;
          quoteSource = 'TBO_LIVE_CHARGES';
        }
      } catch (err: any) {
        this.logger.warn(
          `[CancellationQuote] TBO GetCancellationCharges unavailable for ${booking.bookingReference}: ${err?.message}`,
        );
      }
    }

    if (!involuntaryWaiverApplied && quoteSource !== 'TBO_LIVE_CHARGES') {
      // Fallback strictly to airline fare rule metadata (non-refundable -> base fare non-refundable, statutory taxes refundable)
      if (eligibility.isNonRefundable) {
        airlineCancellationPenalty = historicalBaseSelling;
      } else {
        const rules = this.extractProviderRules(booking);
        const ruleCancelCharge = Number(rules.penaltyCharges?.CancellationCharge || 0);
        airlineCancellationPenalty =
          ruleCancelCharge > 0
            ? roundMoney(Math.min(originalSellingPrice, ruleCancelCharge * selectedPassengers.length))
            : 0;
      }
    }

    const totalDeductions = roundMoney(
      airlineCancellationPenalty + providerCancellationCharges + platformCharges,
    );
    const estimatedCustomerRefund = roundMoney(
      Math.max(0, originalSellingPrice - totalDeductions),
    );
    const refundableTaxesAndFees = roundMoney(
      Math.min(estimatedCustomerRefund, historicalTaxes),
    );
    const nonRefundableCharges = roundMoney(
      Math.max(0, originalSellingPrice - estimatedCustomerRefund),
    );

    const response: Record<string, unknown> = {
      bookingReference: booking.bookingReference,
      currency: booking.currency || 'INR',
      cancellationType: dto.cancellationType || 'VOLUNTARY',
      isPartial,
      involuntaryWaiverApplied,
      quoteSource,
      originalSellingPrice,
      airlineCancellationPenalty,
      providerCancellationCharges,
      refundableTaxesAndFees,
      nonRefundableCharges,
      platformCharges,
      estimatedCustomerRefund,
      airlineRulesSummary: eligibility.airlineRulesSummary,
      providerRemarks,
      liveProviderCancellationEnabled: this.isLivePostBookingEnabled(),
      selectedPassengers: selectedPassengers.map((p: any) => ({
        id: p.id,
        name: `${p.title} ${p.firstName} ${p.lastName}`.trim(),
        type: p.type,
      })),
    };

    if (isSuperAdmin && internalProviderRefundEstimate !== null) {
      response.internalProviderRefundEstimate = internalProviderRefundEstimate;
    }

    return response;
  }

  /**
   * Confirm a cancellation request, submit to TBO (when live ticketing is enabled),
   * handle timeouts safely as PENDING_VERIFICATION, and trigger refunds only upon verified cancellation.
   */
  async confirmCancellation(
    reference: string,
    dto: ConfirmCancellationInput,
    user: any,
  ) {
    const booking = await this.loadAuthorizedBooking(reference, user);
    const isSuperAdmin = user?.role === 'SUPER_ADMIN';

    const idempotencyKey =
      dto.idempotencyKey ||
      `cancel:${booking.id}:${(dto.passengerIds || ['ALL']).slice().sort().join(',')}`;

    // Idempotency return if the exact same cancellation request was already submitted
    const existingByKey = await this.prisma.cancellationRequest.findUnique({
      where: { idempotencyKey },
      include: { refunds: true },
    });
    if (existingByKey) {
      return {
        idempotentReplay: true,
        cancellationRequest: this.sanitizeCancellationRequest(existingByKey, isSuperAdmin),
        refunds: (existingByKey.refunds || []).map((r) =>
          this.refundService.sanitizeRefundForUser(r, isSuperAdmin),
        ),
      };
    }

    // Re-validate eligibility and compute authoritative quote from historical booking data
    const quote = (await this.getCancellationQuote(
      reference,
      {
        passengerIds: dto.passengerIds,
        cancellationType: dto.cancellationType,
        reason: dto.reason,
      },
      user,
    )) as any;

    // Double check no concurrent active cancellation request exists
    const activeConflict = await this.prisma.cancellationRequest.findFirst({
      where: {
        bookingId: booking.id,
        status: { in: [...ACTIVE_CANCELLATION_STATUSES] },
      },
    });
    if (activeConflict) {
      throw new ConflictException(
        `Cancellation request ${activeConflict.reference} is already in progress (${activeConflict.status}).`,
      );
    }

    const selectedPassengerIds: string[] = quote.selectedPassengers.map((p: any) => p.id);
    const selectedTickets = (booking.tickets || []).filter((t: any) =>
      selectedPassengerIds.includes(t.passengerId),
    );
    const numericTicketIds = selectedTickets
      .map((t: any) => (t.providerTicketId && /^\d+$/.test(t.providerTicketId) ? Number(t.providerTicketId) : null))
      .filter((id: number | null): id is number => id !== null);

    const cancelRef = `CXL-${Date.now().toString(36).toUpperCase()}-${Math.floor(
      1000 + Math.random() * 9000,
    )}`;
    const targetUserId = booking.customer?.userId || user?.id || null;
    const flightSummary = this.buildFlightSummary(booking);

    // Persist CancellationRequest in IN_PROGRESS state before calling provider
    let cancelRequest = await this.prisma.cancellationRequest.create({
      data: {
        reference: cancelRef,
        idempotencyKey,
        bookingId: booking.id,
        businessAccountId: booking.businessAccountId || null,
        requestedByUserId: user?.id || null,
        cancellationType: quote.involuntaryWaiverApplied
          ? 'AIRLINE_CANCELLED'
          : dto.cancellationType || 'VOLUNTARY',
        isPartial: Boolean(quote.isPartial),
        passengerIds: selectedPassengerIds as any,
        ticketIds: selectedTickets.map((t: any) => t.id) as any,
        status: 'IN_PROGRESS',
        originalSellingPrice: new Prisma.Decimal(quote.originalSellingPrice),
        estimatedAirlinePenalty: new Prisma.Decimal(quote.airlineCancellationPenalty),
        estimatedProviderCharges: new Prisma.Decimal(quote.providerCancellationCharges),
        estimatedPlatformFee: new Prisma.Decimal(quote.platformCharges),
        estimatedRefundAmount: new Prisma.Decimal(quote.estimatedCustomerRefund),
        currency: booking.currency || 'INR',
        reason: dto.reason || (quote.involuntaryWaiverApplied ? 'Airline-initiated cancellation' : 'Customer requested cancellation'),
      },
    });

    await this.prisma.auditLog.create({
      data: {
        userId: user?.id || null,
        action: 'CANCELLATION_REQUESTED',
        entityName: 'CancellationRequest',
        entityId: cancelRequest.id,
        details: {
          bookingReference: booking.bookingReference,
          cancellationReference: cancelRef,
          isPartial: quote.isPartial,
          estimatedRefundAmount: quote.estimatedCustomerRefund,
        } as any,
      },
    });

    if (targetUserId) {
      await this.notificationsService.sendBookingNotification({
        userId: targetUserId,
        bookingId: booking.id,
        bookingReference: booking.bookingReference,
        category: 'CANCELLATION_REQUESTED',
        idempotencyKey: `notif:cancel-req:${cancelRequest.id}`,
        title: `Cancellation Request Received (${booking.bookingReference})`,
        flightSummary,
        statusLabel: 'Cancellation Requested',
        details: `Cancellation request ${cancelRef} has been submitted. Estimated refund: ${booking.currency || 'INR'} ${Number(quote.estimatedCustomerRefund).toFixed(2)}.`,
        type: 'INFO',
        metadata: { cancellationReference: cancelRef },
      });
    }

    // Staging Safety Gate: never execute live TBO SendChangeRequest or fake cancellation when TBO_LIVE_TICKETING_ENABLED !== 'true'
    if (!this.isLivePostBookingEnabled() || !isNumericTboId(booking.tboBookingId)) {
      cancelRequest = await this.prisma.cancellationRequest.update({
        where: { id: cancelRequest.id },
        data: {
          status: 'PENDING_VERIFICATION',
          providerRemarks: !this.isLivePostBookingEnabled()
            ? 'TBO live post-booking mutations are disabled in staging mode. Request queued for verified provider processing or Super Admin reconciliation.'
            : 'Booking does not have a live numeric TBO BookingId. Request queued for verified reconciliation.',
        },
      });

      return {
        idempotentReplay: false,
        cancellationRequest: this.sanitizeCancellationRequest(cancelRequest, isSuperAdmin),
        refunds: [],
        message:
          'Cancellation request recorded and queued for provider verification. Refunds are issued once provider cancellation is confirmed.',
      };
    }

    // Live TBO Cancellation Submission
    const startMs = Date.now();
    try {
      let providerRes: any;
      let operation = 'SendChangeRequest';

      if (booking.status === BookingStatus.BOOKED && booking.tboPnr) {
        operation = 'ReleasePNRRequest';
        providerRes = await this.tboClient.releasePnrRequest({
          bookingId: booking.tboBookingId!,
          source: 4,
        });
      } else {
        const tboCancellationType: 0 | 1 | 2 | 3 =
          dto.cancellationType === 'NO_SHOW'
            ? 1
            : dto.cancellationType === 'AIRLINE_CANCELLED'
              ? 2
              : 3;

        providerRes = await this.tboClient.sendChangeRequest({
          bookingId: booking.tboBookingId!,
          requestType: quote.isPartial ? 2 : 1,
          cancellationType: tboCancellationType,
          remarks: dto.reason || `Cancellation ${cancelRef}`,
          ticketIds: quote.isPartial && numericTicketIds.length > 0 ? numericTicketIds : undefined,
          sectors:
            quote.isPartial && booking.segments.length > 0
              ? booking.segments.map((s: any) => ({
                  Origin: s.originAirport,
                  Destination: s.destinationAirport,
                }))
              : undefined,
        });
      }

      await this.prisma.bookingProviderLog.create({
        data: {
          bookingId: booking.id,
          operation,
          endpoint: operation,
          requestPayloadMasked: {
            bookingId: booking.tboBookingId,
            requestType: quote.isPartial ? 2 : 1,
            cancellationRef: cancelRef,
          } as any,
          responsePayloadMasked: providerRes as any,
          statusCode: 200,
          durationMs: Date.now() - startMs,
        },
      });

      return await this.applyTboCancellationResponse(
        booking,
        cancelRequest,
        providerRes,
        selectedTickets,
        user?.id,
        isSuperAdmin,
      );
    } catch (err: any) {
      // Timeout or network uncertainty: NEVER blindly retry! Mark PENDING_VERIFICATION for reconciliation.
      this.logger.error(
        `[Cancellation] Provider timeout/error on ${cancelRef}: ${err?.message}`,
      );

      await this.prisma.bookingProviderLog.create({
        data: {
          bookingId: booking.id,
          operation: 'SendChangeRequest',
          endpoint: 'SendChangeRequest',
          requestPayloadMasked: { bookingId: booking.tboBookingId, cancellationRef: cancelRef } as any,
          responsePayloadMasked: { error: err?.message || 'Timeout or provider error' } as any,
          statusCode: err?.response?.status || 504,
          durationMs: Date.now() - startMs,
        },
      });

      cancelRequest = await this.prisma.cancellationRequest.update({
        where: { id: cancelRequest.id },
        data: {
          status: 'PENDING_VERIFICATION',
          providerRemarks: `Provider call uncertain (${err?.message || 'timeout'}). Queued for status verification — do not duplicate.`,
        },
      });

      return {
        idempotentReplay: false,
        cancellationRequest: this.sanitizeCancellationRequest(cancelRequest, isSuperAdmin),
        refunds: [],
        message:
          'Provider response was delayed. Your cancellation is marked Pending Verification and will be automatically reconciled.',
      };
    }
  }

  /**
   * Interpret TBO SendChangeRequest / GetChangeRequestStatus response and apply exact state transitions.
   */
  private async applyTboCancellationResponse(
    booking: any,
    cancelRequest: any,
    providerRes: any,
    selectedTickets: any[],
    actorUserId?: string,
    isSuperAdmin = false,
  ) {
    const outer = providerRes?.Response || providerRes || {};
    const crList: any[] = Array.isArray(outer?.TicketCRInfo)
      ? outer.TicketCRInfo
      : outer?.ChangeRequestId
        ? [outer]
        : [];
    const primaryCr = crList[0] || null;
    const responseStatus = Number(outer?.ResponseStatus ?? 0);
    const errorCode = Number(outer?.Error?.ErrorCode ?? 0);
    const errorMessage = outer?.Error?.ErrorMessage || null;

    const tboChangeRequestId = primaryCr?.ChangeRequestId
      ? String(primaryCr.ChangeRequestId)
      : cancelRequest.tboChangeRequestId || null;
    const crStatus = Number(primaryCr?.ChangeRequestStatus ?? (responseStatus === 1 && !primaryCr ? 4 : 0));

    const targetUserId = booking.customer?.userId || actorUserId || null;
    const flightSummary = this.buildFlightSummary(booking);

    // Explicit failure / rejection from provider
    if (
      crStatus === 5 ||
      ((responseStatus === 2 || responseStatus === 3 || responseStatus === 4) &&
        errorCode > 0 &&
        !tboChangeRequestId)
    ) {
      const nextStatus = crStatus === 5 ? 'REJECTED' : 'FAILED';
      const updated = await this.prisma.cancellationRequest.update({
        where: { id: cancelRequest.id },
        data: {
          status: nextStatus,
          tboChangeRequestId,
          providerStatusCode: crStatus || errorCode,
          providerRemarks: primaryCr?.Remarks || errorMessage || 'Cancellation rejected by airline/provider.',
          rawProviderResponse: providerRes as any,
        },
      });

      if (targetUserId) {
        await this.notificationsService.sendBookingNotification({
          userId: targetUserId,
          bookingId: booking.id,
          bookingReference: booking.bookingReference,
          category: 'CANCELLATION_FAILED',
          idempotencyKey: `notif:cancel-failed:${updated.id}`,
          title: `Cancellation Request Unsuccessful (${booking.bookingReference})`,
          flightSummary,
          statusLabel: nextStatus === 'REJECTED' ? 'Cancellation Rejected' : 'Cancellation Failed',
          details: `Cancellation request ${updated.reference} could not be completed by the airline (${updated.providerRemarks}).`,
          requiredAction: 'Please review your booking details or contact support for assistance.',
          type: 'ALERT',
          metadata: { cancellationReference: updated.reference },
        });
      }

      return {
        idempotentReplay: false,
        cancellationRequest: this.sanitizeCancellationRequest(updated, isSuperAdmin),
        refunds: [],
      };
    }

    // Confirmed completed cancellation (TBO ChangeRequestStatus === 4 or ReleasePNRResponse Status 1)
    if (crStatus === 4) {
      const confirmedAirlinePenalty = roundMoney(
        Number(
          primaryCr?.CancellationCharge ?? cancelRequest.estimatedAirlinePenalty ?? 0,
        ),
      );
      const confirmedProviderRefund =
        primaryCr?.RefundedAmount !== undefined && primaryCr?.RefundedAmount !== null
          ? roundMoney(Math.max(0, Number(primaryCr.RefundedAmount)))
          : null;
      const originalSelling = roundMoney(Number(cancelRequest.originalSellingPrice));
      const confirmedCustomerRefund =
        cancelRequest.cancellationType === 'AIRLINE_CANCELLED'
          ? originalSelling
          : roundMoney(
              Math.max(
                0,
                originalSelling -
                  confirmedAirlinePenalty -
                  Number(cancelRequest.estimatedProviderCharges || 0) -
                  Number(cancelRequest.estimatedPlatformFee || 0),
              ),
            );

      const updatedCancel = await this.prisma.$transaction(async (tx) => {
        const updated = await tx.cancellationRequest.update({
          where: { id: cancelRequest.id },
          data: {
            status: 'CANCELLED',
            tboChangeRequestId,
            tboCreditNoteNo: primaryCr?.CreditNoteNo ? String(primaryCr.CreditNoteNo) : null,
            providerStatusCode: 4,
            providerRemarks: primaryCr?.Remarks || 'Confirmed cancelled by provider.',
            confirmedAirlinePenalty: new Prisma.Decimal(confirmedAirlinePenalty),
            confirmedProviderRefund:
              confirmedProviderRefund !== null
                ? new Prisma.Decimal(confirmedProviderRefund)
                : null,
            confirmedCustomerRefund: new Prisma.Decimal(confirmedCustomerRefund),
            rawProviderResponse: providerRes as any,
            confirmedAt: new Date(),
          },
        });

        const ticketIdsToCancel =
          selectedTickets.length > 0
            ? selectedTickets.map((t: any) => t.id)
            : Array.isArray(cancelRequest.ticketIds)
              ? (cancelRequest.ticketIds as string[])
              : [];

        if (ticketIdsToCancel.length > 0) {
          await tx.ticket.updateMany({
            where: { id: { in: ticketIdsToCancel } },
            data: { status: 'CANCELLED' },
          });
        }

        const remainingActiveTickets = await tx.ticket.count({
          where: {
            bookingId: booking.id,
            status: { notIn: ['CANCELLED', 'VOID'] },
          },
        });

        if (!cancelRequest.isPartial || remainingActiveTickets === 0) {
          await tx.booking.update({
            where: { id: booking.id },
            data: { status: BookingStatus.CANCELLED },
          });

          await tx.bookingStatusHistory.create({
            data: {
              bookingId: booking.id,
              fromStatus: booking.status,
              toStatus: BookingStatus.CANCELLED,
              reason: `Provider confirmed cancellation (${updated.reference})`,
              changedByUserId: actorUserId || null,
            },
          });
        }

        await tx.auditLog.create({
          data: {
            userId: actorUserId || null,
            action: 'CANCELLATION_CONFIRMED',
            entityName: 'CancellationRequest',
            entityId: updated.id,
            details: {
              bookingReference: booking.bookingReference,
              tboChangeRequestId,
              tboCreditNoteNo: updated.tboCreditNoteNo,
              confirmedCustomerRefund,
            } as any,
          },
        });

        return updated;
      });

      if (targetUserId) {
        await this.notificationsService.sendBookingNotification({
          userId: targetUserId,
          bookingId: booking.id,
          bookingReference: booking.bookingReference,
          category: 'CANCELLATION_CONFIRMED',
          idempotencyKey: `notif:cancel-confirmed:${updatedCancel.id}`,
          title: `Flight Cancellation Confirmed (${booking.bookingReference})`,
          flightSummary,
          statusLabel: 'Cancelled',
          details: `Cancellation ${updatedCancel.reference} has been confirmed by the airline. Confirmed refund amount: ${booking.currency || 'INR'} ${confirmedCustomerRefund.toFixed(2)}.`,
          type: 'SUCCESS',
          metadata: {
            cancellationReference: updatedCancel.reference,
            confirmedCustomerRefund,
          },
        });
      }

      const refunds: any[] = [];
      if (confirmedCustomerRefund > 0) {
        const refund = await this.refundService.initiateRefund({
          bookingId: booking.id,
          idempotencyKey: `refund:cancel:${updatedCancel.id}`,
          amount: confirmedCustomerRefund,
          providerRefundAmount: confirmedProviderRefund,
          airlinePenalty: confirmedAirlinePenalty,
          providerCharges: Number(cancelRequest.estimatedProviderCharges || 0),
          platformFee: Number(cancelRequest.estimatedPlatformFee || 0),
          reason: `Flight cancellation refund (${updatedCancel.reference})`,
          cancellationRequestId: updatedCancel.id,
          approvedByUserId: actorUserId,
        });
        refunds.push(this.refundService.sanitizeRefundForUser(refund, isSuperAdmin));
      }

      return {
        idempotentReplay: false,
        cancellationRequest: this.sanitizeCancellationRequest(updatedCancel, isSuperAdmin),
        refunds,
      };
    }

    // Pending / Assigned / Acknowledged / Unassigned (1, 2, 3, 7) -> PENDING_VERIFICATION
    const pendingUpdated = await this.prisma.cancellationRequest.update({
      where: { id: cancelRequest.id },
      data: {
        status: 'PENDING_VERIFICATION',
        tboChangeRequestId,
        providerStatusCode: crStatus || null,
        providerRemarks:
          primaryCr?.Remarks ||
          'Provider acknowledged cancellation request; awaiting final airline credit note.',
        rawProviderResponse: providerRes as any,
      },
    });

    return {
      idempotentReplay: false,
      cancellationRequest: this.sanitizeCancellationRequest(pendingUpdated, isSuperAdmin),
      refunds: [],
      message:
        'Cancellation submitted to provider and is awaiting final airline confirmation.',
    };
  }

  /**
   * Reconcile a pending cancellation request against TBO GetChangeRequestStatus (BullMQ worker or Super Admin).
   */
  async reconcileCancellation(cancellationRequestId: string, actorUserId?: string) {
    const req = await this.prisma.cancellationRequest.findUnique({
      where: { id: cancellationRequestId },
      include: {
        booking: {
          include: {
            tickets: true,
            segments: true,
            customer: true,
          },
        },
        refunds: true,
      },
    });

    if (!req) {
      throw new NotFoundException(`Cancellation request ${cancellationRequestId} not found.`);
    }

    if (req.status === 'CANCELLED' || req.status === 'REJECTED' || req.status === 'FAILED') {
      return {
        id: req.id,
        reference: req.reference,
        status: req.status,
        reconciled: false,
        message: `Cancellation request is already in terminal state ${req.status}.`,
      };
    }

    if (!req.tboChangeRequestId) {
      return {
        id: req.id,
        reference: req.reference,
        status: req.status,
        reconciled: false,
        message:
          'No provider ChangeRequestId exists yet (e.g. staging mode or awaiting provider submission).',
      };
    }

    const statusRes = await this.tboClient.getChangeRequestStatus(req.tboChangeRequestId);

    const selectedTickets = (req.booking.tickets || []).filter((t: any) =>
      Array.isArray(req.ticketIds) ? (req.ticketIds as string[]).includes(t.id) : false,
    );

    const applied = await this.applyTboCancellationResponse(
      req.booking,
      req,
      statusRes,
      selectedTickets,
      actorUserId,
      true,
    );

    return {
      id: req.id,
      reference: req.reference,
      status: applied.cancellationRequest?.status || req.status,
      reconciled: true,
      refunds: applied.refunds,
    };
  }

  /**
   * Sweep all pending cancellation requests with a TBO ChangeRequestId (invoked by BullMQ worker).
   */
  async reconcilePendingCancellations(limit = 25) {
    const pending = await this.prisma.cancellationRequest.findMany({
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
        await this.reconcileCancellation(item.id);
        reconciled += 1;
      } catch (err: any) {
        errors += 1;
        this.logger.warn(
          `[CancellationReconcile] Failed for ${item.reference}: ${err?.message}`,
        );
      }
    }

    return {
      scanned: pending.length,
      reconciled,
      errors,
    };
  }

  /**
   * Strip internal provider refund figures and raw payloads from customer responses.
   */
  sanitizeCancellationRequest(req: any, isSuperAdmin = false) {
    if (!req) return null;
    const base = {
      id: req.id,
      reference: req.reference,
      bookingId: req.bookingId,
      cancellationType: req.cancellationType,
      isPartial: Boolean(req.isPartial),
      passengerIds: req.passengerIds || [],
      status: req.status,
      originalSellingPrice: roundMoney(Number(req.originalSellingPrice || 0)),
      estimatedAirlinePenalty: roundMoney(Number(req.estimatedAirlinePenalty || 0)),
      estimatedProviderCharges: roundMoney(Number(req.estimatedProviderCharges || 0)),
      estimatedPlatformFee: roundMoney(Number(req.estimatedPlatformFee || 0)),
      estimatedRefundAmount: roundMoney(Number(req.estimatedRefundAmount || 0)),
      confirmedAirlinePenalty:
        req.confirmedAirlinePenalty !== null && req.confirmedAirlinePenalty !== undefined
          ? roundMoney(Number(req.confirmedAirlinePenalty))
          : null,
      confirmedCustomerRefund:
        req.confirmedCustomerRefund !== null && req.confirmedCustomerRefund !== undefined
          ? roundMoney(Number(req.confirmedCustomerRefund))
          : null,
      currency: req.currency || 'INR',
      reason: req.reason || null,
      providerRemarks: req.providerRemarks || null,
      confirmedAt: req.confirmedAt || null,
      createdAt: req.createdAt,
      updatedAt: req.updatedAt,
    };

    if (isSuperAdmin) {
      return {
        ...base,
        tboChangeRequestId: req.tboChangeRequestId || null,
        tboCreditNoteNo: req.tboCreditNoteNo || null,
        providerStatusCode: req.providerStatusCode ?? null,
        confirmedProviderRefund:
          req.confirmedProviderRefund !== null && req.confirmedProviderRefund !== undefined
            ? roundMoney(Number(req.confirmedProviderRefund))
            : null,
        adminNotes: req.adminNotes || null,
      };
    }

    return base;
  }
}
