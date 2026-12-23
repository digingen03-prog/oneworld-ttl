import { Injectable, BadRequestException, NotFoundException, Logger, Optional } from '@nestjs/common';
import { Queue } from 'bullmq';
import { PendingBookingReconciliationService } from './pending-booking-reconciliation.service';
import { ExpiredReservationCleanupService } from './expired-reservation-cleanup.service';
import { PostBookingWorkersService } from './post-booking-workers.service';
import { BullMqBootstrapService, BullMqBootstrapStatus } from './bullmq-bootstrap.service';
import { QUEUE_NAMES } from './queue.constants';

export interface QueueMetricsSummary {
  name: string;
  connected: boolean;
  counts: {
    waiting: number;
    active: number;
    completed: number;
    failed: number;
    delayed: number;
    paused: number;
  };
  stalledCount: number;
  recentFailedJobs: Array<{
    id: string;
    name: string;
    attemptsMade: number;
    failedReason: string;
    timestamp: number;
  }>;
}

@Injectable()
export class QueueMonitorService {
  private readonly logger = new Logger(QueueMonitorService.name);

  constructor(
    private readonly reconciliationService: PendingBookingReconciliationService,
    private readonly cleanupService: ExpiredReservationCleanupService,
    @Optional() private readonly postBookingWorkersService?: PostBookingWorkersService,
    @Optional() private readonly bootstrapService?: BullMqBootstrapService,
  ) {}

  private getQueueRegistry(): Array<{ name: string; queue: Queue | null; stalledCount: number }> {
    const base = [
      {
        name: QUEUE_NAMES.PENDING_BOOKING_RECONCILIATION,
        queue: this.reconciliationService.getQueue(),
        stalledCount: this.reconciliationService.getStalledCount(),
      },
      {
        name: QUEUE_NAMES.EXPIRED_RESERVATION_CLEANUP,
        queue: this.cleanupService.getQueue(),
        stalledCount: this.cleanupService.getStalledCount(),
      },
    ];
    if (this.postBookingWorkersService) {
      return [...base, ...this.postBookingWorkersService.getQueueRegistryEntries()];
    }
    return base;
  }

  async getQueuesStatus(): Promise<{
    redisConfigured: { host: string; port: number };
    workerBootstrap?: BullMqBootstrapStatus;
    queues: QueueMetricsSummary[];
    timestamp: string;
  }> {
    const registry = this.getQueueRegistry();
    const queues: QueueMetricsSummary[] = [];

    for (const item of registry) {
      if (!item.queue) {
        queues.push({
          name: item.name,
          connected: false,
          counts: { waiting: 0, active: 0, completed: 0, failed: 0, delayed: 0, paused: 0 },
          stalledCount: item.stalledCount,
          recentFailedJobs: [],
        });
        continue;
      }

      try {
        const [counts, failedJobs] = await Promise.all([
          Promise.race([
            item.queue.getJobCounts('waiting', 'active', 'completed', 'failed', 'delayed', 'paused'),
            new Promise<never>((_, reject) =>
              setTimeout(() => reject(new Error('Redis queue metrics timeout')), 2000),
            ),
          ]),
          Promise.race([
            item.queue.getFailed(0, 10),
            new Promise<never>((_, reject) =>
              setTimeout(() => reject(new Error('Redis failed jobs timeout')), 2000),
            ),
          ]),
        ]);

        queues.push({
          name: item.name,
          connected: true,
          counts: {
            waiting: counts.waiting || 0,
            active: counts.active || 0,
            completed: counts.completed || 0,
            failed: counts.failed || 0,
            delayed: counts.delayed || 0,
            paused: counts.paused || 0,
          },
          stalledCount: item.stalledCount,
          recentFailedJobs: (failedJobs || []).map((j) => ({
            id: String(j.id || ''),
            name: j.name,
            attemptsMade: j.attemptsMade || 0,
            failedReason: j.failedReason || 'Unknown failure',
            timestamp: j.timestamp || Date.now(),
          })),
        });
      } catch (err: any) {
        this.logger.warn(`Queue metrics unavailable for ${item.name}: ${err?.message}`);
        queues.push({
          name: item.name,
          connected: false,
          counts: { waiting: 0, active: 0, completed: 0, failed: 0, delayed: 0, paused: 0 },
          stalledCount: item.stalledCount,
          recentFailedJobs: [],
        });
      }
    }

    return {
      redisConfigured: {
        host: process.env.REDIS_HOST || 'localhost',
        port: parseInt(process.env.REDIS_PORT || '6379', 10),
      },
      ...(this.bootstrapService
        ? { workerBootstrap: this.bootstrapService.getBootstrapStatus() }
        : {}),
      queues,
      timestamp: new Date().toISOString(),
    };
  }

  async retryFailedJob(queueName: string, jobId: string) {
    const entry = this.getQueueRegistry().find((q) => q.name === queueName);
    if (!entry) {
      throw new BadRequestException(`Unknown queue: ${queueName}`);
    }
    if (!entry.queue) {
      throw new BadRequestException(`Queue ${queueName} is not connected to Redis.`);
    }

    const job = await entry.queue.getJob(jobId);
    if (!job) {
      throw new NotFoundException(`Job ${jobId} not found in queue ${queueName}.`);
    }

    await job.retry();
    return {
      queue: queueName,
      jobId,
      status: 'REQUEUED',
    };
  }

  async triggerReconciliationSweep() {
    return this.reconciliationService.reconcilePendingBookingsBatch(25);
  }

  async triggerExpiredCleanupSweep(expiryMinutes?: number) {
    return this.cleanupService.cleanupExpiredDraftReservations(expiryMinutes);
  }

  async triggerCancellationReconciliationSweep() {
    return (
      this.postBookingWorkersService?.runCancellationReconciliationSweep() ?? {
        scanned: 0,
        reconciled: 0,
        errors: 0,
      }
    );
  }

  async triggerRefundReconciliationSweep() {
    return (
      this.postBookingWorkersService?.runRefundReconciliationSweep() ?? {
        scanned: 0,
        checked: 0,
      }
    );
  }

  async triggerFlightChangeReconciliationSweep() {
    return (
      this.postBookingWorkersService?.runFlightChangeReconciliationSweep() ?? {
        scanned: 0,
        reconciled: 0,
        errors: 0,
      }
    );
  }

  async triggerScheduleChangeSyncSweep() {
    return (
      this.postBookingWorkersService?.runScheduleChangeSyncSweep() ?? {
        upcomingBookings: 0,
        polledLiveBookings: 0,
        changesDetected: 0,
        errors: 0,
      }
    );
  }

  async triggerFailedNotificationRetrySweep() {
    return (
      this.postBookingWorkersService?.runFailedNotificationRetrySweep() ?? {
        scanned: 0,
        retried: 0,
        delivered: 0,
      }
    );
  }
}
