import { Injectable, Logger, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { Queue, Worker, Job } from 'bullmq';
import {
  QUEUE_NAMES,
  getBullMqConnectionOptions,
  getBullMqQueuePrefix,
  shouldAttachBullMqWorkers,
  formatRedisError,
} from './queue.constants';

@Injectable()
export class TestQueueService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(TestQueueService.name);
  private queue: Queue | null = null;
  private worker: Worker | null = null;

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

    try {
      const prefix = getBullMqQueuePrefix(QUEUE_NAMES.TEST);
      this.queue = new Queue(QUEUE_NAMES.TEST, { connection, prefix });
      this.queue.on('error', () => {
        // handled quietly when Redis is offline
      });
      this.worker = new Worker(
        QUEUE_NAMES.TEST,
        async (job: Job) => {
          this.logger.log(`Processing test job: ${job.id} - data: ${JSON.stringify(job.data)}`);
          return { processed: true, timestamp: new Date().toISOString() };
        },
        { connection, prefix },
      );

      this.worker.on('completed', (job) => {
        this.logger.log(`Job ${job.id} completed successfully.`);
      });

      this.worker.on('failed', (job, err) => {
        this.logger.warn(`Job ${job?.id} failed: ${formatRedisError(err)}`);
      });

      this.worker.on('error', () => {
        // handled quietly when Redis is offline
      });
    } catch {
      this.logger.warn('Redis not available; BullMQ test worker deferred.');
    }
  }

  async onModuleDestroy() {
    await this.worker?.close().catch(() => undefined);
    await this.queue?.close().catch(() => undefined);
  }

  async addTestJob(name: string, data: Record<string, unknown>) {
    if (this.queue) {
      return await this.queue.add(name, data, {
        attempts: 3,
        backoff: {
          type: 'exponential',
          delay: 1000,
        },
      });
    }
    return null;
  }
}
