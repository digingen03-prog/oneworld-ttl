import { Injectable, Logger, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { Queue, Worker, Job } from 'bullmq';
import { PrismaService } from '../database/prisma.service';
import { BookingsService } from '../modules/bookings/bookings.service';
import { BookingStatus } from '../common/types';
import {
  QUEUE_NAMES,
  getBullMqConnectionOptions,
  getBullMqQueuePrefix,
  shouldAttachBullMqWorkers,
  createThrottledRedisWarn,
  formatRedisError,
} from './queue.constants';

export interface ReconciliationSweepResult {
  scanned: number;
  confirmedTicketed: number;
  confirmedFailed: number;
  stillPending: number;
  skipped: number;
  errors: number;
  details: Array<{
    bookingId: string;
    bookingReference: string;
    outcome: string;
  }>;
}

@Injectable()
export class PendingBookingReconciliationService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PendingBookingReconciliationService.name);
  private queue: Queue | null = null;
  private worker: Worker | null = null;
  private stalledCount = 0;

  constructor(
    private readonly prisma: PrismaService,
    private readonly bookingsService: BookingsService,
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
      'Reconciliation queue connection notice',
    );
    const warnWorkerError = createThrottledRedisWarn(
      this.logger,
      'Reconciliation worker connection notice',
    );
    try {
      const prefix = getBullMqQueuePrefix(QUEUE_NAMES.PENDING_BOOKING_RECONCILIATION);
      this.queue = new Queue(QUEUE_NAMES.PENDING_BOOKING_RECONCILIATION, {
        connection,
        prefix,
        defaultJobOptions: {
          attempts: 5,
          backoff: {
            type: 'exponential',
            delay: 30000,
          },
          removeOnComplete: { count: 100 },
          removeOnFail: { count: 200 },
        },
      });
      this.queue.on('error', warnQueueError);

      this.worker = new Worker(
        QUEUE_NAMES.PENDING_BOOKING_RECONCILIATION,
        async (job: Job) => {
          if (job.name === 'reconcile-single' && job.data?.bookingId) {
            return this.reconcileSingleBooking(String(job.data.bookingId));
          }
          return this.reconcilePendingBookingsBatch(job.data?.limit || 25);
        },
        {
          connection,
          prefix,
          concurrency: 2,
        },
      );

      this.worker.on('completed', (job) => {
        this.logger.log(`[ReconciliationWorker] Job ${job.id} (${job.name}) completed.`);
      });

      this.worker.on('failed', (job, err) => {
        this.logger.warn(
          `[ReconciliationWorker] Job ${job?.id} (${job?.name}) failed on attempt ${job?.attemptsMade}: ${formatRedisError(err)}`,
        );
      });

      this.worker.on('stalled', (jobId) => {
        this.stalledCount += 1;
        this.logger.warn(`[ReconciliationWorker] Job ${jobId} stalled.`);
      });

      this.worker.on('error', warnWorkerError);

      // Register recurring schedule non-blockingly so startup never hangs if Redis is down
      const intervalMs = parseInt(
        process.env.RECONCILIATION_INTERVAL_MS || String(5 * 60 * 1000),
        10,
      );
      this.queue
        .add(
          'reconcile-pending-sweep',
          { limit: 25 },
          {
            repeat: { every: intervalMs },
            jobId: 'recurring-pending-reconciliation-sweep',
          },
        )
        .catch((err) => {
          this.logger.warn(`Could not register recurring reconciliation schedule: ${formatRedisError(err)}`);
        });
    } catch (err: any) {
      this.logger.warn(`BullMQ Reconciliation Worker deferred: ${formatRedisError(err)}`);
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

  async enqueueBookingReconciliation(bookingId: string) {
    if (!this.queue) return null;
    return this.queue.add(
      'reconcile-single',
      { bookingId },
      {
        jobId: `reconcile-booking-${bookingId}`,
        attempts: 5,
        backoff: { type: 'exponential', delay: 30000 },
      },
    );
  }

  async reconcileSingleBooking(bookingId: string) {
    const result: any = await this.bookingsService.reconcileBooking(bookingId);
    const outcome = result?.reconciliationOutcome || 'UNKNOWN';

    await this.writeAuditLogSafe({
      action: 'BACKGROUND_BOOKING_RECONCILIATION',
      entityName: 'Booking',
      entityId: bookingId,
      details: {
        bookingReference: result?.bookingReference,
        status: result?.status,
        outcome,
        tboPnr: result?.tboPnr || null,
      },
    });

    if (outcome === 'PROVIDER_ERROR') {
      throw new Error(`Transient TBO reconciliation error for booking ${bookingId}; retrying with backoff.`);
    }

    return {
      bookingId,
      bookingReference: result?.bookingReference,
      outcome,
      status: result?.status,
    };
  }

  /**
   * Sweep all eligible PENDING_VERIFICATION bookings and reconcile against TBO GetBookingDetails.
   * Never blindly retries TBO Ticket issuance.
   */
  async reconcilePendingBookingsBatch(limit = 25): Promise<ReconciliationSweepResult> {
    const eligibleBookings = await this.prisma.booking.findMany({
      where: {
        status: BookingStatus.PENDING_VERIFICATION,
      },
      orderBy: { updatedAt: 'asc' },
      take: limit,
      select: {
        id: true,
        bookingReference: true,
        tboTraceId: true,
        tboPnr: true,
        tboBookingId: true,
      },
    });

    const summary: ReconciliationSweepResult = {
      scanned: eligibleBookings.length,
      confirmedTicketed: 0,
      confirmedFailed: 0,
      stillPending: 0,
      skipped: 0,
      errors: 0,
      details: [],
    };

    for (const bk of eligibleBookings) {
      // In staging mode without provider PNR/BookingId, skip dev-mock traces cleanly
      if (bk.tboTraceId.startsWith('dev-mock-')) {
        summary.skipped += 1;
        summary.details.push({
          bookingId: bk.id,
          bookingReference: bk.bookingReference,
          outcome: 'STAGING_DEV_MOCK_SKIPPED',
        });
        continue;
      }

      try {
        const res: any = await this.bookingsService.reconcileBooking(bk.id);
        const outcome = res?.reconciliationOutcome || 'STILL_PENDING';

        if (outcome === 'CONFIRMED_TICKETED' || outcome === 'ALREADY_TICKETED') {
          summary.confirmedTicketed += 1;
        } else if (outcome === 'CONFIRMED_FAILED') {
          summary.confirmedFailed += 1;
        } else if (outcome === 'PROVIDER_ERROR') {
          summary.errors += 1;
        } else {
          summary.stillPending += 1;
        }

        summary.details.push({
          bookingId: bk.id,
          bookingReference: bk.bookingReference,
          outcome,
        });

        await this.writeAuditLogSafe({
          action: 'BACKGROUND_BOOKING_RECONCILIATION',
          entityName: 'Booking',
          entityId: bk.id,
          details: {
            bookingReference: bk.bookingReference,
            outcome,
            finalStatus: res?.status,
          },
        });
      } catch (err: any) {
        summary.errors += 1;
        this.logger.warn(
          `[ReconciliationWorker] Error reconciling ${bk.bookingReference}: ${err?.message}`,
        );
        summary.details.push({
          bookingId: bk.id,
          bookingReference: bk.bookingReference,
          outcome: `ERROR: ${err?.message || 'Unknown error'}`,
        });
      }
    }

    if (summary.scanned > 0) {
      this.logger.log(
        `[ReconciliationWorker] Sweep complete: scanned=${summary.scanned}, ticketed=${summary.confirmedTicketed}, failed=${summary.confirmedFailed}, pending=${summary.stillPending}, errors=${summary.errors}`,
      );
    }

    return summary;
  }

  private async writeAuditLogSafe(data: {
    action: string;
    entityName: string;
    entityId?: string;
    details?: any;
  }) {
    if (!(this.prisma as any).auditLog?.create) return;
    try {
      await this.prisma.auditLog.create({ data });
    } catch {
      // non-fatal audit write
    }
  }
}
