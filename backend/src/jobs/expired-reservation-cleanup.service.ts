import { Injectable, Logger, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { Queue, Worker, Job } from 'bullmq';
import { PrismaService } from '../database/prisma.service';
import { BusinessWalletService } from '../modules/business-wallet/business-wallet.service';
import { BookingStatus, WalletReservationStatus } from '../common/types';
import {
  QUEUE_NAMES,
  getBullMqConnectionOptions,
  getBullMqQueuePrefix,
  shouldAttachBullMqWorkers,
  createThrottledRedisWarn,
  formatRedisError,
} from './queue.constants';

export interface ExpiredCleanupResult {
  scanned: number;
  expiredAndCancelled: number;
  reservationsReleased: number;
  skippedActiveOrUncertain: number;
  errors: number;
  releasedBookingReferences: string[];
}

const ELIGIBLE_EXPIRABLE_STATUSES: BookingStatus[] = [
  BookingStatus.DRAFT,
  BookingStatus.PENDING_PAYMENT,
];

@Injectable()
export class ExpiredReservationCleanupService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ExpiredReservationCleanupService.name);
  private queue: Queue | null = null;
  private worker: Worker | null = null;
  private stalledCount = 0;

  constructor(
    private readonly prisma: PrismaService,
    private readonly walletService: BusinessWalletService,
  ) {}

  async onModuleInit() {
    if (!(await shouldAttachBullMqWorkers())) {
      return;
    }
    await this.ensureWorkersAttached();
  }

  async ensureWorkersAttached(): Promise<void> {
    if (this.queue || this.worker) {
      return;
    }

    const connection = getBullMqConnectionOptions();
    const warnQueueError = createThrottledRedisWarn(
      this.logger,
      'Cleanup queue connection notice',
    );
    const warnWorkerError = createThrottledRedisWarn(
      this.logger,
      'Cleanup worker connection notice',
    );
    try {
      const prefix = getBullMqQueuePrefix(QUEUE_NAMES.EXPIRED_RESERVATION_CLEANUP);
      this.queue = new Queue(QUEUE_NAMES.EXPIRED_RESERVATION_CLEANUP, {
        connection,
        prefix,
        defaultJobOptions: {
          attempts: 3,
          backoff: {
            type: 'exponential',
            delay: 15000,
          },
          removeOnComplete: { count: 100 },
          removeOnFail: { count: 200 },
        },
      });
      this.queue.on('error', warnQueueError);

      this.worker = new Worker(
        QUEUE_NAMES.EXPIRED_RESERVATION_CLEANUP,
        async (job: Job) => {
          return this.cleanupExpiredDraftReservations(job.data?.expiryMinutes);
        },
        {
          connection,
          prefix,
          concurrency: 1,
        },
      );

      this.worker.on('completed', (job) => {
        this.logger.log(`[ExpiredCleanupWorker] Job ${job.id} completed.`);
      });

      this.worker.on('failed', (job, err) => {
        this.logger.warn(
          `[ExpiredCleanupWorker] Job ${job?.id} failed on attempt ${job?.attemptsMade}: ${formatRedisError(err)}`,
        );
      });

      this.worker.on('stalled', (jobId) => {
        this.stalledCount += 1;
        this.logger.warn(`[ExpiredCleanupWorker] Job ${jobId} stalled.`);
      });

      this.worker.on('error', warnWorkerError);

      const intervalMs = parseInt(
        process.env.CLEANUP_INTERVAL_MS || String(5 * 60 * 1000),
        10,
      );
      this.queue
        .add(
          'cleanup-expired-drafts',
          {},
          {
            repeat: { every: intervalMs },
            jobId: 'recurring-expired-reservation-cleanup',
          },
        )
        .catch((err) => {
          this.logger.warn(`Could not register recurring cleanup schedule: ${formatRedisError(err)}`);
        });
    } catch (err: any) {
      this.logger.warn(`BullMQ Expired Cleanup Worker deferred: ${formatRedisError(err)}`);
    }
  }

  async onModuleDestroy() {
    await this.worker?.close().catch(() => undefined);
    await this.queue?.close().catch(() => undefined);
  }

  getQueue(): Queue | null {
    return this.queue;
  }

  getStalledCount(): number {
    return this.stalledCount;
  }

  /**
   * Safely identify expired DRAFT / PENDING_PAYMENT bookings and atomically release any
   * pending wallet reservations with reversing double-entry ledger entries.
   * Strictly refuses to touch bookings with active/uncertain ticketing, issued tickets, or successful payments.
   */
  async cleanupExpiredDraftReservations(
    expiryMinutesOverride?: number,
  ): Promise<ExpiredCleanupResult> {
    const expiryMinutes =
      expiryMinutesOverride ??
      parseInt(process.env.BOOKING_DRAFT_EXPIRY_MINUTES || '30', 10);
    const now = new Date();
    const cutoff = new Date(now.getTime() - expiryMinutes * 60 * 1000);

    const candidates = await this.prisma.booking.findMany({
      where: {
        status: { in: ELIGIBLE_EXPIRABLE_STATUSES as any },
        OR: [{ offerExpiresAt: { lt: now } }, { createdAt: { lt: cutoff } }],
      },
      include: {
        walletReservation: true,
        payments: true,
        tickets: true,
        providerBooking: true,
      },
      orderBy: { createdAt: 'asc' },
      take: 50,
    });

    const result: ExpiredCleanupResult = {
      scanned: candidates.length,
      expiredAndCancelled: 0,
      reservationsReleased: 0,
      skippedActiveOrUncertain: 0,
      errors: 0,
      releasedBookingReferences: [],
    };

    for (const candidate of candidates) {
      // Safety guards: never release or cancel if tickets exist, provider booking exists, or payment succeeded
      const hasIssuedTickets = Array.isArray(candidate.tickets) && candidate.tickets.length > 0;
      const hasProviderBooking = Boolean(candidate.providerBooking || candidate.tboPnr);
      const hasSuccessfulPayment =
        Array.isArray(candidate.payments) &&
        candidate.payments.some((p: any) => p.status === 'SUCCESS');

      if (hasIssuedTickets || hasProviderBooking || hasSuccessfulPayment) {
        result.skippedActiveOrUncertain += 1;
        this.logger.warn(
          `[ExpiredCleanupWorker] Skipping ${candidate.bookingReference}: has tickets/PNR/successful payment.`,
        );
        continue;
      }

      try {
        const outcome = await this.prisma.$transaction(async (tx) => {
          // Re-fetch inside transaction to prevent concurrent/duplicate releases
          const fresh = await tx.booking.findUnique({
            where: { id: candidate.id },
            include: {
              walletReservation: true,
              tickets: true,
              providerBooking: true,
              payments: true,
            },
          });

          if (!fresh || !ELIGIBLE_EXPIRABLE_STATUSES.includes(fresh.status as BookingStatus)) {
            return { cancelled: false, released: false };
          }

          if (
            (fresh.tickets && fresh.tickets.length > 0) ||
            fresh.providerBooking ||
            fresh.tboPnr ||
            (fresh.payments && fresh.payments.some((p: any) => p.status === 'SUCCESS'))
          ) {
            return { cancelled: false, released: false };
          }

          let released = false;
          if (
            fresh.walletReservation &&
            fresh.walletReservation.status === WalletReservationStatus.PENDING
          ) {
            const releaseRes = await this.walletService.releaseWalletReservation(
              tx,
              fresh.id,
              `Expired booking draft (${expiryMinutes}m timeout)`,
            );
            released = Boolean(releaseRes);
          }

          await tx.booking.update({
            where: { id: fresh.id },
            data: { status: BookingStatus.CANCELLED },
          });

          await tx.bookingStatusHistory.create({
            data: {
              bookingId: fresh.id,
              fromStatus: fresh.status,
              toStatus: BookingStatus.CANCELLED,
              reason: `Booking draft expired after ${expiryMinutes} minutes; reservation released automatically.`,
            },
          });

          if ((tx as any).auditLog?.create) {
            await tx.auditLog.create({
              data: {
                action: 'EXPIRED_DRAFT_RESERVATION_CLEANUP',
                entityName: 'Booking',
                entityId: fresh.id,
                details: {
                  bookingReference: fresh.bookingReference,
                  previousStatus: fresh.status,
                  walletReservationReleased: released,
                  expiryMinutes,
                },
              },
            });
          }

          return { cancelled: true, released };
        });

        if (outcome.cancelled) {
          result.expiredAndCancelled += 1;
          result.releasedBookingReferences.push(candidate.bookingReference);
        }
        if (outcome.released) {
          result.reservationsReleased += 1;
        }
      } catch (err: any) {
        result.errors += 1;
        this.logger.error(
          `[ExpiredCleanupWorker] Failed to expire booking ${candidate.bookingReference}: ${err?.message}`,
        );
      }
    }

    if (result.expiredAndCancelled > 0) {
      this.logger.log(
        `[ExpiredCleanupWorker] Cleanup complete: cancelled=${result.expiredAndCancelled}, reservationsReleased=${result.reservationsReleased}`,
      );
    }

    return result;
  }
}
