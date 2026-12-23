import { Injectable, Logger, OnModuleInit, OnModuleDestroy, Optional } from '@nestjs/common';
import {
  isBullMqWorkersEnabled,
  shouldAttachBullMqWorkers,
  formatRedisError,
} from './queue.constants';
import { PendingBookingReconciliationService } from './pending-booking-reconciliation.service';
import { ExpiredReservationCleanupService } from './expired-reservation-cleanup.service';
import { PostBookingWorkersService } from './post-booking-workers.service';
import { TestQueueService } from './test.processor';

export interface BullMqBootstrapStatus {
  attached: boolean;
  retryAttempts: number;
  retryPending: boolean;
  maxRetryAttempts: number;
  exhausted: boolean;
}

@Injectable()
export class BullMqBootstrapService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(BullMqBootstrapService.name);
  private retryTimer: NodeJS.Timeout | null = null;
  private inFlightBootstrapPromise: Promise<boolean> | null = null;
  private retryAttempts = 0;
  private attached = false;
  private destroyed = false;

  private readonly maxRetryAttempts = parseInt(
    process.env.BULLMQ_RECOVERY_MAX_ATTEMPTS || '10',
    10,
  );
  private readonly baseRetryDelayMs = parseInt(
    process.env.BULLMQ_RECOVERY_BASE_DELAY_MS || '5000',
    10,
  );
  private readonly maxRetryDelayMs = 60000;

  constructor(
    @Optional() private readonly reconciliationService?: PendingBookingReconciliationService,
    @Optional() private readonly cleanupService?: ExpiredReservationCleanupService,
    @Optional() private readonly postBookingWorkersService?: PostBookingWorkersService,
    @Optional() private readonly testQueueService?: TestQueueService,
  ) {}

  async onModuleInit() {
    await this.attemptBootstrap();
  }

  onModuleDestroy() {
    this.destroyed = true;
    this.clearRetryTimer();
  }

  private clearRetryTimer() {
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
  }

  async attemptBootstrap(): Promise<boolean> {
    if (this.destroyed || !isBullMqWorkersEnabled()) {
      return false;
    }

    if (this.attached) {
      return true;
    }

    if (this.inFlightBootstrapPromise) {
      return this.inFlightBootstrapPromise;
    }

    this.inFlightBootstrapPromise = (async () => {
      try {
        const ready = await shouldAttachBullMqWorkers();
        if (this.destroyed) {
          return false;
        }

        if (ready) {
          try {
            await Promise.all([
              this.reconciliationService?.ensureWorkersAttached(),
              this.cleanupService?.ensureWorkersAttached(),
              this.postBookingWorkersService?.ensureWorkersAttached(),
              this.testQueueService?.ensureWorkersAttached(),
            ]);
          } catch (err: any) {
            this.logger.warn(
              `Partial BullMQ worker attachment failure: ${formatRedisError(err)}`,
            );
            if (!this.destroyed && process.env.NODE_ENV === 'production') {
              this.scheduleRetry();
            }
            return false;
          }

          if (this.destroyed) {
            return false;
          }

          this.attached = true;
          this.clearRetryTimer();
          if (this.retryAttempts > 0) {
            this.logger.log(
              `Recovered and attached all BullMQ queues/workers after ${this.retryAttempts} retry attempt(s).`,
            );
          }
          return true;
        }

        if (!this.destroyed && process.env.NODE_ENV === 'production') {
          this.scheduleRetry();
        }
        return false;
      } finally {
        this.inFlightBootstrapPromise = null;
      }
    })();

    return this.inFlightBootstrapPromise;
  }

  /**
   * Operator-controlled recovery trigger after maxRetryAttempts exhaustion.
   * Guarded against concurrent execution and shutdown.
   */
  async resetAndRetry(): Promise<boolean> {
    if (this.destroyed || !isBullMqWorkersEnabled()) {
      return false;
    }

    if (this.attached) {
      return true;
    }

    if (this.inFlightBootstrapPromise) {
      return this.inFlightBootstrapPromise;
    }

    this.clearRetryTimer();
    this.retryAttempts = 0;
    return this.attemptBootstrap();
  }

  private scheduleRetry() {
    if (this.destroyed || this.attached || this.retryTimer) {
      return;
    }
    if (this.retryAttempts >= this.maxRetryAttempts) {
      this.logger.error(
        `Exhausted ${this.maxRetryAttempts} Valkey credential recovery attempts; BullMQ workers remain paused until resetAndRetry() or restart.`,
      );
      return;
    }

    const attemptNumber = this.retryAttempts + 1;
    const delayMs = Math.min(
      this.baseRetryDelayMs * Math.pow(2, this.retryAttempts),
      this.maxRetryDelayMs,
    );

    this.logger.warn(
      `BullMQ worker attachment deferred (attempt ${attemptNumber}/${this.maxRetryAttempts}); retrying in ${delayMs}ms.`,
    );

    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      if (this.destroyed) {
        return;
      }
      this.retryAttempts += 1;
      void this.attemptBootstrap();
    }, delayMs);

    this.retryTimer.unref?.();
  }

  getBootstrapStatus(): BullMqBootstrapStatus {
    return {
      attached: this.attached,
      retryAttempts: this.retryAttempts,
      retryPending: Boolean(this.retryTimer),
      maxRetryAttempts: this.maxRetryAttempts,
      exhausted:
        !this.attached &&
        !this.retryTimer &&
        this.retryAttempts >= this.maxRetryAttempts,
    };
  }
}
