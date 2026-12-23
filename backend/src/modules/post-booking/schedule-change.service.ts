import {
  Injectable,
  BadRequestException,
  NotFoundException,
  Logger,
} from '@nestjs/common';
import { createHash } from 'crypto';
import { PrismaService } from '../../database/prisma.service';
import { TboClient } from '../../integrations/tbo/tbo.client';
import { EticketPdfService } from '../bookings/eticket-pdf.service';
import { NotificationsService } from '../notifications/notifications.service';
import { CancellationService } from './cancellation.service';
import { BookingStatus } from '../../common/types';
import {
  AdminUpdateScheduleChangeInput,
  ScheduleChangeDecisionInput,
} from '../../common/validation';

function isNumericTboId(val?: string | null): boolean {
  return Boolean(val && /^\d+$/.test(String(val).trim()));
}

type DetectedChangeType =
  | 'AIRLINE_CANCELLATION'
  | 'POSTPONEMENT'
  | 'DEPARTURE_TIME_CHANGE'
  | 'ARRIVAL_TIME_CHANGE'
  | 'FLIGHT_NUMBER_CHANGE'
  | 'CONNECTING_FLIGHT_CHANGE'
  | 'SIGNIFICANT_ITINERARY_CHANGE';

interface NormalizedSegment {
  airlineCode: string;
  airlineName: string;
  flightNumber: string;
  originAirport: string;
  originTerminal: string | null;
  destinationAirport: string;
  destinationTerminal: string | null;
  departureTime: string;
  arrivalTime: string;
  durationMinutes: number;
  cabinClass: string;
}

@Injectable()
export class ScheduleChangeService {
  private readonly logger = new Logger(ScheduleChangeService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly tboClient: TboClient,
    private readonly eticketPdfService: EticketPdfService,
    private readonly notificationsService: NotificationsService,
    private readonly cancellationService: CancellationService,
  ) {}

  private normalizeStoredSegments(segments: any[]): NormalizedSegment[] {
    return (segments || []).map((s: any) => ({
      airlineCode: String(s.airlineCode || ''),
      airlineName: String(s.airlineName || s.airlineCode || ''),
      flightNumber: String(s.flightNumber || ''),
      originAirport: String(s.originAirport || ''),
      originTerminal: s.originTerminal || null,
      destinationAirport: String(s.destinationAirport || ''),
      destinationTerminal: s.destinationTerminal || null,
      departureTime:
        s.departureTime instanceof Date ? s.departureTime.toISOString() : String(s.departureTime || ''),
      arrivalTime:
        s.arrivalTime instanceof Date ? s.arrivalTime.toISOString() : String(s.arrivalTime || ''),
      durationMinutes: Number(s.durationMinutes || 120),
      cabinClass: String(s.cabinClass || 'ECONOMY'),
    }));
  }

  private normalizeTboSegments(tboSegments: any[]): NormalizedSegment[] {
    if (!Array.isArray(tboSegments)) return [];
    const flattened = Array.isArray(tboSegments[0]) ? tboSegments.flat() : tboSegments;
    return flattened.map((seg: any) => ({
      airlineCode: String(seg?.Airline?.AirlineCode || seg?.AirlineCode || ''),
      airlineName: String(
        seg?.Airline?.AirlineName || seg?.Airline?.AirlineCode || seg?.AirlineName || '',
      ),
      flightNumber: String(seg?.Airline?.FlightNumber || seg?.FlightNumber || ''),
      originAirport: String(seg?.Origin?.Airport?.AirportCode || seg?.OriginAirport || ''),
      originTerminal: seg?.Origin?.Airport?.Terminal || null,
      destinationAirport: String(
        seg?.Destination?.Airport?.AirportCode || seg?.DestinationAirport || '',
      ),
      destinationTerminal: seg?.Destination?.Airport?.Terminal || null,
      departureTime: seg?.Origin?.DepTime
        ? new Date(seg.Origin.DepTime).toISOString()
        : new Date().toISOString(),
      arrivalTime: seg?.Destination?.ArrTime
        ? new Date(seg.Destination.ArrTime).toISOString()
        : new Date().toISOString(),
      durationMinutes: Number(seg?.Duration || 120),
      cabinClass: String(seg?.CabinClass || 'ECONOMY'),
    }));
  }

  /**
   * Compare stored itinerary vs live TBO GetBookingDetails itinerary and classify disruption accurately.
   */
  classifyItineraryDiff(
    stored: NormalizedSegment[],
    live: NormalizedSegment[],
    providerStatus?: number | string | null,
  ): DetectedChangeType | null {
    // TBO FlightItinerary.Status: 2 = Cancelled / 6 = Cancelled by Airline (or explicit status text)
    const statusStr = String(providerStatus ?? '').toUpperCase();
    const isProviderCancelled =
      statusStr === '2' ||
      statusStr === '6' ||
      statusStr.includes('CANCEL') ||
      (stored.length > 0 && live.length === 0);

    if (isProviderCancelled) {
      return 'AIRLINE_CANCELLATION';
    }

    if (stored.length === 0 || live.length === 0) {
      return null;
    }

    if (stored.length !== live.length) {
      return 'CONNECTING_FLIGHT_CHANGE';
    }

    let depShiftMinutesMax = 0;
    let arrShiftMinutesMax = 0;
    let dateChanged = false;
    let flightNumberChanged = false;
    let routeChanged = false;

    for (let i = 0; i < stored.length; i++) {
      const a = stored[i];
      const b = live[i];

      if (a.originAirport !== b.originAirport || a.destinationAirport !== b.destinationAirport) {
        routeChanged = true;
      }

      if (a.airlineCode !== b.airlineCode || a.flightNumber !== b.flightNumber) {
        flightNumberChanged = true;
      }

      const depA = new Date(a.departureTime).getTime();
      const depB = new Date(b.departureTime).getTime();
      if (!Number.isNaN(depA) && !Number.isNaN(depB)) {
        const depDiffMins = Math.abs(depB - depA) / 60000;
        depShiftMinutesMax = Math.max(depShiftMinutesMax, depDiffMins);
        if (a.departureTime.slice(0, 10) !== b.departureTime.slice(0, 10)) {
          dateChanged = true;
        }
      }

      const arrA = new Date(a.arrivalTime).getTime();
      const arrB = new Date(b.arrivalTime).getTime();
      if (!Number.isNaN(arrA) && !Number.isNaN(arrB)) {
        const arrDiffMins = Math.abs(arrB - arrA) / 60000;
        arrShiftMinutesMax = Math.max(arrShiftMinutesMax, arrDiffMins);
      }
    }

    if (routeChanged) {
      return 'CONNECTING_FLIGHT_CHANGE';
    }

    if (dateChanged || depShiftMinutesMax >= 180) {
      return flightNumberChanged ? 'SIGNIFICANT_ITINERARY_CHANGE' : 'POSTPONEMENT';
    }

    if (flightNumberChanged && (depShiftMinutesMax >= 15 || arrShiftMinutesMax >= 15)) {
      return 'SIGNIFICANT_ITINERARY_CHANGE';
    }

    if (flightNumberChanged) {
      return 'FLIGHT_NUMBER_CHANGE';
    }

    if (depShiftMinutesMax >= 15) {
      return 'DEPARTURE_TIME_CHANGE';
    }

    if (arrShiftMinutesMax >= 15) {
      return 'ARRIVAL_TIME_CHANGE';
    }

    return null;
  }

  /**
   * Poll TBO GetBookingDetails for a single booking, detect airline cancellations or schedule changes,
   * deduplicate via deterministic fingerprint, preserve original itinerary permanently, and notify customer.
   */
  async detectScheduleChangesForBooking(bookingId: string) {
    const booking = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      include: {
        segments: { orderBy: { departureTime: 'asc' } },
        customer: true,
        businessAccount: true,
      },
    });

    if (!booking || booking.status !== BookingStatus.TICKETED) {
      return { bookingId, detected: false, duplicate: false, reason: 'Booking not TICKETED' };
    }

    if (!isNumericTboId(booking.tboBookingId) && !booking.tboPnr) {
      return {
        bookingId,
        detected: false,
        duplicate: false,
        reason: 'Missing provider booking reference',
      };
    }

    const providerRes = await this.tboClient.getBookingDetails({
      bookingId: isNumericTboId(booking.tboBookingId) ? booking.tboBookingId! : undefined,
      pnr: booking.tboPnr || undefined,
    });

    return this.evaluateProviderBookingSnapshot(booking, providerRes);
  }

  /**
   * Core diff & persistence engine (also callable directly by tests or webhook/ingestion adapters).
   */
  async evaluateProviderBookingSnapshot(booking: any, providerRes: any) {
    const outer = providerRes?.Response || providerRes || {};
    const itinerary = outer?.FlightItinerary || outer?.Response?.FlightItinerary || outer;
    const providerStatus = itinerary?.Status ?? outer?.Status ?? null;
    const liveSegments = this.normalizeTboSegments(itinerary?.Segments || []);
    const currentStored = this.normalizeStoredSegments(booking.segments || []);

    const changeType = this.classifyItineraryDiff(currentStored, liveSegments, providerStatus);
    if (!changeType) {
      return { bookingId: booking.id, detected: false };
    }

    // Preserve permanent original itinerary on booking if not already snapshotted
    const permanentOriginal =
      booking.originalItinerarySnapshot && Array.isArray(booking.originalItinerarySnapshot)
        ? booking.originalItinerarySnapshot
        : currentStored;

    if (!booking.originalItinerarySnapshot) {
      await this.prisma.booking.update({
        where: { id: booking.id },
        data: { originalItinerarySnapshot: permanentOriginal as any },
      });
    }

    // Deterministic fingerprint prevents duplicate alerts for identical provider schedule change
    const fingerprint = createHash('sha256')
      .update(
        JSON.stringify({
          changeType,
          providerStatus,
          liveSegments: liveSegments.map((s) => ({
            f: `${s.airlineCode}${s.flightNumber}`,
            o: s.originAirport,
            d: s.destinationAirport,
            dep: s.departureTime,
            arr: s.arrivalTime,
          })),
        }),
      )
      .digest('hex')
      .slice(0, 24);

    const idempotencyKey = `sched:${booking.id}:${changeType}:${fingerprint}`;

    const existing = await this.prisma.scheduleChange.findUnique({
      where: { idempotencyKey },
    });
    if (existing) {
      return {
        bookingId: booking.id,
        detected: true,
        duplicate: true,
        scheduleChange: existing,
      };
    }

    const ref = `SCH-${Date.now().toString(36).toUpperCase()}-${Math.floor(
      1000 + Math.random() * 9000,
    )}`;

    const scheduleChange = await this.prisma.scheduleChange.create({
      data: {
        reference: ref,
        idempotencyKey,
        bookingId: booking.id,
        businessAccountId: booking.businessAccountId || null,
        providerPnr: itinerary?.PNR || booking.tboPnr || null,
        providerChangeReference: itinerary?.BookingId ? String(itinerary.BookingId) : null,
        changeType,
        originalItinerary: permanentOriginal as any,
        updatedItinerary: liveSegments as any,
        rawProviderSnapshot: {
          status: providerStatus,
          pnr: itinerary?.PNR || booking.tboPnr,
          detectedAt: new Date().toISOString(),
        } as any,
        involuntaryWaiverEligible: true,
        notificationStatus: 'PENDING',
        customerDecision: 'PENDING',
        adminStatus: 'OPEN',
        verifiedProviderOutcome: false,
      },
    });

    await this.prisma.auditLog.create({
      data: {
        action: 'AIRLINE_SCHEDULE_CHANGE_DETECTED',
        entityName: 'ScheduleChange',
        entityId: scheduleChange.id,
        details: {
          bookingReference: booking.bookingReference,
          changeType,
          reference: ref,
        } as any,
      },
    });

    const targetUserId = booking.customer?.userId || null;
    if (targetUserId) {
      const firstSeg = currentStored[0];
      const lastSeg = currentStored[currentStored.length - 1];
      const flightSummary = firstSeg
        ? `${firstSeg.airlineCode}${firstSeg.flightNumber} ${firstSeg.originAirport} -> ${lastSeg?.destinationAirport || firstSeg.destinationAirport}`
        : booking.bookingReference;

      const isAirlineCancelled = changeType === 'AIRLINE_CANCELLATION';
      await this.notificationsService.sendBookingNotification({
        userId: targetUserId,
        bookingId: booking.id,
        bookingReference: booking.bookingReference,
        category: isAirlineCancelled
          ? 'AIRLINE_FLIGHT_CANCELLED'
          : 'AIRLINE_SCHEDULE_CHANGE_DETECTED',
        idempotencyKey: `notif:sched-detect:${scheduleChange.id}`,
        title: isAirlineCancelled
          ? `Urgent: Airline Cancelled Your Flight (${booking.bookingReference})`
          : `Airline Schedule Change Detected (${booking.bookingReference})`,
        flightSummary,
        statusLabel: isAirlineCancelled ? 'Airline Cancelled' : 'Schedule Changed',
        details: isAirlineCancelled
          ? `The airline has cancelled your scheduled flight. You are eligible for an involuntary waiver (full refund without voluntary cancellation penalties) or alternative rebooking.`
          : `The airline has updated your itinerary (${changeType.replace(/_/g, ' ').toLowerCase()}). Please review the original vs updated schedule in your booking details.`,
        requiredAction:
          'Open your booking to accept the revised itinerary, request an alternative flight, or request an involuntary cancellation & refund.',
        type: 'ALERT',
        metadata: {
          scheduleChangeReference: ref,
          changeType,
          involuntaryWaiverEligible: true,
        },
      });

      await this.notificationsService.sendBookingNotification({
        userId: targetUserId,
        bookingId: booking.id,
        bookingReference: booking.bookingReference,
        category: 'CUSTOMER_ACTION_REQUIRED',
        idempotencyKey: `notif:sched-action:${scheduleChange.id}`,
        title: `Action Required on Booking ${booking.bookingReference}`,
        flightSummary,
        statusLabel: 'Customer Decision Pending',
        details: `Please confirm how you would like to proceed regarding airline update ${ref}.`,
        requiredAction:
          'Choose Accept Revised Schedule, Request Alternative Flight, Request Cancellation/Refund, or Contact Support.',
        type: 'WARNING',
        metadata: { scheduleChangeReference: ref },
      });

      await this.prisma.scheduleChange.update({
        where: { id: scheduleChange.id },
        data: {
          notificationStatus: 'SENT',
          notifiedAt: new Date(),
        },
      });
    }

    return {
      bookingId: booking.id,
      detected: true,
      duplicate: false,
      scheduleChange,
    };
  }

  /**
   * Poll upcoming TICKETED bookings for airline schedule changes / cancellations (BullMQ worker & Super Admin).
   */
  async syncUpcomingBookingsScheduleChanges(limit = 30) {
    const now = new Date();
    const upcoming = await this.prisma.booking.findMany({
      where: {
        status: BookingStatus.TICKETED,
        segments: {
          some: {
            departureTime: { gte: now },
          },
        },
      },
      select: {
        id: true,
        bookingReference: true,
        tboBookingId: true,
        tboPnr: true,
      },
      take: limit,
    });

    let scanned = 0;
    let changesDetected = 0;
    let errors = 0;

    for (const b of upcoming) {
      if (!isNumericTboId(b.tboBookingId)) continue;
      scanned += 1;
      try {
        const res = await this.detectScheduleChangesForBooking(b.id);
        if (res.detected && !res.duplicate) {
          changesDetected += 1;
        }
      } catch (err: any) {
        errors += 1;
        this.logger.warn(
          `[ScheduleChangeSync] Error polling ${b.bookingReference}: ${err?.message}`,
        );
      }
    }

    return {
      upcomingBookings: upcoming.length,
      polledLiveBookings: scanned,
      changesDetected,
      errors,
    };
  }

  /**
   * Customer responds to an airline schedule change / cancellation alert.
   */
  async recordCustomerDecision(
    reference: string,
    scheduleChangeId: string,
    dto: ScheduleChangeDecisionInput,
    user: any,
  ) {
    const booking = await this.prisma.booking.findUnique({
      where: { bookingReference: reference },
      include: {
        segments: true,
        customer: true,
      },
    });

    if (!booking) {
      throw new NotFoundException(`Booking ${reference} not found.`);
    }
    this.eticketPdfService.assertBookingAccess(booking, user);

    const scheduleChange = await this.prisma.scheduleChange.findFirst({
      where: {
        id: scheduleChangeId,
        bookingId: booking.id,
      },
    });
    if (!scheduleChange) {
      throw new NotFoundException(`Schedule change ${scheduleChangeId} not found for booking ${reference}.`);
    }

    const updated = await this.prisma.scheduleChange.update({
      where: { id: scheduleChange.id },
      data: {
        customerDecision: dto.decision,
        customerDecisionAt: new Date(),
        customerDecisionNotes: dto.notes || null,
        adminStatus:
          scheduleChange.adminStatus === 'OPEN' ? 'IN_PROGRESS' : scheduleChange.adminStatus,
      },
    });

    await this.prisma.auditLog.create({
      data: {
        userId: user?.id || null,
        action: 'SCHEDULE_CHANGE_CUSTOMER_DECISION',
        entityName: 'ScheduleChange',
        entityId: updated.id,
        details: {
          bookingReference: booking.bookingReference,
          decision: dto.decision,
          notes: dto.notes || null,
        } as any,
      },
    });

    let followUp: Record<string, unknown> = {};

    if (dto.decision === 'REQUEST_CANCELLATION_REFUND') {
      // Automatically submit involuntary cancellation request with waiver (no voluntary penalty)
      try {
        const cancelResult = await this.cancellationService.confirmCancellation(
          booking.bookingReference,
          {
            cancellationType: 'AIRLINE_CANCELLED',
            reason:
              dto.notes ||
              `Involuntary cancellation due to airline disruption (${scheduleChange.reference})`,
            idempotencyKey: `cancel:involuntary:${scheduleChange.id}`,
            acknowledgeCharges: true,
          },
          user,
        );
        followUp = { cancellationResult: cancelResult };
      } catch (err: any) {
        followUp = { cancellationNote: err?.message };
      }
    } else if (dto.decision === 'CONTACT_SUPPORT') {
      const ticket = await this.prisma.supportTicket.create({
        data: {
          customerId: booking.customerId,
          bookingId: booking.id,
          subject: `Airline Schedule Change Assistance (${booking.bookingReference} / ${scheduleChange.reference})`,
          status: 'OPEN',
          priority: 'HIGH',
        },
      });
      followUp = { supportTicketId: ticket.id };
    }

    return {
      scheduleChange: updated,
      ...followUp,
    };
  }

  /**
   * Super Admin updates or resolves an airline schedule change case.
   * Strictly prevents marking RESOLVED without verifiedProviderOutcome=true.
   */
  async updateScheduleChangeAdmin(
    scheduleChangeId: string,
    dto: AdminUpdateScheduleChangeInput,
    adminUserId: string,
  ) {
    const existing = await this.prisma.scheduleChange.findUnique({
      where: { id: scheduleChangeId },
      include: {
        booking: {
          include: {
            segments: true,
          },
        },
      },
    });

    if (!existing) {
      throw new NotFoundException(`Schedule change ${scheduleChangeId} not found.`);
    }

    const nextVerified =
      dto.verifiedProviderOutcome !== undefined
        ? dto.verifiedProviderOutcome
        : existing.verifiedProviderOutcome;

    if (dto.adminStatus === 'RESOLVED' && !nextVerified) {
      throw new BadRequestException(
        'Cannot mark schedule change RESOLVED without verifiedProviderOutcome=true confirming the provider outcome.',
      );
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      // If customer accepted revised schedule and admin verified provider outcome, update current BookingSegments
      // while preserving booking.originalItinerarySnapshot permanently.
      const updatedItineraryArr = Array.isArray(existing.updatedItinerary)
        ? (existing.updatedItinerary as any[])
        : [];

      if (
        dto.adminStatus === 'RESOLVED' &&
        nextVerified &&
        existing.customerDecision === 'ACCEPT_REVISED' &&
        updatedItineraryArr.length > 0
      ) {
        if (!existing.booking.originalItinerarySnapshot) {
          await tx.booking.update({
            where: { id: existing.bookingId },
            data: { originalItinerarySnapshot: existing.originalItinerary as any },
          });
        }

        await tx.bookingSegment.deleteMany({
          where: { bookingId: existing.bookingId },
        });

        for (const seg of updatedItineraryArr) {
          await tx.bookingSegment.create({
            data: {
              bookingId: existing.bookingId,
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

      const res = await tx.scheduleChange.update({
        where: { id: existing.id },
        data: {
          adminStatus: dto.adminStatus,
          verifiedProviderOutcome: nextVerified,
          involuntaryWaiverEligible:
            dto.involuntaryWaiverEligible !== undefined
              ? dto.involuntaryWaiverEligible
              : existing.involuntaryWaiverEligible,
          handledByUserId: adminUserId,
          adminNotes: dto.adminNotes !== undefined ? dto.adminNotes : existing.adminNotes,
        },
      });

      await tx.auditLog.create({
        data: {
          userId: adminUserId,
          action: 'ADMIN_SCHEDULE_CHANGE_UPDATED',
          entityName: 'ScheduleChange',
          entityId: res.id,
          details: {
            adminStatus: res.adminStatus,
            verifiedProviderOutcome: res.verifiedProviderOutcome,
          } as any,
        },
      });

      return res;
    });

    return updated;
  }
}
