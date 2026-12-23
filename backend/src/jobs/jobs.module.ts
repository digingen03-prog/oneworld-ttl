import { Module, Global, forwardRef, OnModuleDestroy } from '@nestjs/common';
import { closeSharedBullMqConnection } from './queue.constants';
import { TestQueueService } from './test.processor';
import { PendingBookingReconciliationService } from './pending-booking-reconciliation.service';
import { ExpiredReservationCleanupService } from './expired-reservation-cleanup.service';
import { PostBookingWorkersService } from './post-booking-workers.service';
import { QueueMonitorService } from './queue-monitor.service';
import { QueueMonitorController } from './queue-monitor.controller';
import { BullMqBootstrapService } from './bullmq-bootstrap.service';
import { BookingsModule } from '../modules/bookings/bookings.module';
import { BusinessWalletModule } from '../modules/business-wallet/business-wallet.module';
import { PostBookingModule } from '../modules/post-booking/post-booking.module';
import { NotificationsModule } from '../modules/notifications/notifications.module';

@Global()
@Module({
  imports: [
    BookingsModule,
    BusinessWalletModule,
    forwardRef(() => PostBookingModule),
    NotificationsModule,
  ],
  controllers: [QueueMonitorController],
  providers: [
    TestQueueService,
    PendingBookingReconciliationService,
    ExpiredReservationCleanupService,
    PostBookingWorkersService,
    BullMqBootstrapService,
    QueueMonitorService,
  ],
  exports: [
    TestQueueService,
    PendingBookingReconciliationService,
    ExpiredReservationCleanupService,
    PostBookingWorkersService,
    BullMqBootstrapService,
    QueueMonitorService,
  ],
})
export class JobsModule implements OnModuleDestroy {
  async onModuleDestroy() {
    await closeSharedBullMqConnection();
  }
}
