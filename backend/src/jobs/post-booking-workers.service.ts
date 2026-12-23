import {
  Injectable,
  Logger,
  OnModuleInit,
  OnModuleDestroy,
  Optional,
} from '@nestjs/common';
import { Queue, Worker } from 'bullmq';
import {
  QUEUE_NAMES,
  getBullMqConnectionOptions,
  getBullMqQueuePrefix,
  shouldAttachBullMqWorkers,
  createThrottledRedisWarn,
  formatRedisError,
} from './queue.constants';
import { CancellationService } from '../modules/post-booking/cancellation.service';
import { RefundService } from '../modules/post-booking/refund.service';
import { FlightChangeService } from '../modules/post-booking/flight-change.service';
import { ScheduleChangeService } from '../modules/post-booking/schedule-change.service';
import { NotificationsService } from '../modules/notifications/notifications.service';

interface ManagedQueueEntry {
  name: string;
  queue: Queue | null;
  worker: Worker | null;
  stalledCount: number;
}

@Injectable()
export class PostBookingWorkersService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PostBookingWorkersService.name);
  private readonly entries = new Map<string, ManagedQueueEntry>();

  constructor(
    @Optional() private readonly cancellationService?: CancellationService,
    @Optional() private readonly refundService?: RefundService,
    @Optional() private readonly flightChangeService?: FlightChangeService,
    @Optional() private readonly scheduleChangeService?: ScheduleChangeService,
    @Optional() private readonly notificationsService?: NotificationsService,
  ) {}

  async onModuleInit() {
    if (!(await shouldAttachBullMqWorkers())) {
      return;
    }
    await this.ensureWorkersAttached();
  }

  async ensureWorkersAttached(): Promise<void> {
    const connection = getBullMqConnectionOptions();

    const configs: Array<{
      name: string;
      everyMs: number;
      handler: () => Promise<unknown>;
    }> = [
      {
        name: QUEUE_NAMES.PENDING_CANCELLATION_RECONCILIATION,
        everyMs: 10 * 60 * 1000, // every 10 min
        handler: () => this.runCancellationReconciliationSweep(),
      },
      {
        name: QUEUE_NAMES.PENDING_REFUND_RECONCILIATION,
        everyMs: 15 * 60 * 1000, // every 15 min
        handler: () => this.runRefundReconciliationSweep(),
      },
      {
        name: QUEUE_NAMES.PENDING_FLIGHT_CHANGE_RECONCILIATION,
        everyMs: 15 * 60 * 1000, // every 15 min
        handler: () => this.runFlightChangeReconciliationSweep(),
      },
      {
        name: QUEUE_NAMES.AIRLINE_SCHEDULE_CHANGE_SYNC,
        everyMs: 30 * 60 * 1000, // every 30 min
        handler: () => this.runScheduleChangeSyncSweep(),
      },
      {
        name: QUEUE_NAMES.FAILED_NOTIFICATION_RETRY,
        everyMs: 5 * 60 * 1000, // every 5 min
        handler: () => this.runFailedNotificationRetrySweep(),
      },
    ];

    for (const cfg of configs) {
      const existing = this.entries.get(cfg.name);
      if (existing?.queue || existing?.worker) {
        continue;
      }

      const entry: ManagedQueueEntry = existing || {
        name: cfg.name,
        queue: null,
        worker: null,
        stalledCount: 0,
      };

      try {
        const prefix = getBullMqQueuePrefix(cfg.name);
        const queue = new Queue(cfg.name, {
          connection,
          prefix,
          defaultJobOptions: {
            attempts: 3,
            backoff: { type: 'exponential', delay: 5000 },
            removeOnComplete: 50,
            removeOnFail: 100,
          },
        });
        queue.on(
          'error',
          createThrottledRedisWarn(this.logger, `[Queue:${cfg.name}] Redis error`),
        );

        const worker = new Worker(
          cfg.name,
          async () => {
            return cfg.handler();
          },
          { connection, prefix, concurrency: 1 },
        );
        worker.on(
          'error',
          createThrottledRedisWarn(this.logger, `[Worker:${cfg.name}] Redis error`),
        );
        worker.on('stalled', () => {
          entry.stalledCount += 1;
        });

        // Schedule idempotent repeatable sweep (non-blocking if Redis offline)
        queue
          .add(
            `${cfg.name}-sweep`,
            {},
            {
              repeat: { every: cfg.everyMs },
              jobId: `${cfg.name}-repeatable`,
            },
          )
          .catch((err) => {
            this.logger.warn(
              `[Queue:${cfg.name}] Could not schedule repeatable job: ${formatRedisError(err)}`,
            );
          });

        entry.queue = queue;
        entry.worker = worker;
      } catch (err: any) {
        this.logger.warn(`[PostBookingWorkers] Failed to initialize ${cfg.name}: ${formatRedisError(err)}`);
      }

      this.entries.set(cfg.name, entry);
    }
  }

  async onModuleDestroy() {
    for (const entry of this.entries.values()) {
      await entry.worker?.close().catch(() => undefined);
      await entry.queue?.close().catch(() => undefined);
    }
  }

  getQueueRegistryEntries(): Array<{ name: string; queue: Queue | null; stalledCount: number }> {
    const names = [
      QUEUE_NAMES.PENDING_CANCELLATION_RECONCILIATION,
      QUEUE_NAMES.PENDING_REFUND_RECONCILIATION,
      QUEUE_NAMES.PENDING_FLIGHT_CHANGE_RECONCILIATION,
      QUEUE_NAMES.AIRLINE_SCHEDULE_CHANGE_SYNC,
      QUEUE_NAMES.FAILED_NOTIFICATION_RETRY,
    ];
    return names.map((name) => {
      const entry = this.entries.get(name);
      return {
        name,
        queue: entry?.queue || null,
        stalledCount: entry?.stalledCount || 0,
      };
    });
  }

  async runCancellationReconciliationSweep() {
    if (!this.cancellationService) return { scanned: 0, reconciled: 0, errors: 0 };
    return this.cancellationService.reconcilePendingCancellations(25);
  }

  async runRefundReconciliationSweep() {
    if (!this.refundService) return { scanned: 0, checked: 0 };
    return this.refundService.reconcilePendingRefunds(25);
  }

  async runFlightChangeReconciliationSweep() {
    if (!this.flightChangeService) return { scanned: 0, reconciled: 0, errors: 0 };
    return this.flightChangeService.reconcilePendingFlightChanges(25);
  }

  async runScheduleChangeSyncSweep() {
    if (!this.scheduleChangeService) {
      return { upcomingBookings: 0, polledLiveBookings: 0, changesDetected: 0, errors: 0 };
    }
    return this.scheduleChangeService.syncUpcomingBookingsScheduleChanges(30);
  }

  async runFailedNotificationRetrySweep() {
    if (!this.notificationsService) return { scanned: 0, retried: 0, delivered: 0 };
    return this.notificationsService.retryFailedNotifications(5);
  }
}
