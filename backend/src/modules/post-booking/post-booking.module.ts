import { Module, forwardRef } from '@nestjs/common';
import { TboModule } from '../../integrations/tbo/tbo.module';
import { FlightsModule } from '../flights/flights.module';
import { BookingsModule } from '../bookings/bookings.module';
import { BusinessWalletModule } from '../business-wallet/business-wallet.module';
import { FinancialLedgerModule } from '../financial-ledger/financial-ledger.module';
import { PaymentsModule } from '../payments/payments.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { RefundService } from './refund.service';
import { CancellationService } from './cancellation.service';
import { FlightChangeService } from './flight-change.service';
import { ScheduleChangeService } from './schedule-change.service';
import { PostBookingController } from './post-booking.controller';
import { AdminPostBookingController } from './admin-post-booking.controller';

@Module({
  imports: [
    TboModule,
    FlightsModule,
    forwardRef(() => BookingsModule),
    BusinessWalletModule,
    FinancialLedgerModule,
    forwardRef(() => PaymentsModule),
    NotificationsModule,
  ],
  controllers: [PostBookingController, AdminPostBookingController],
  providers: [
    RefundService,
    CancellationService,
    FlightChangeService,
    ScheduleChangeService,
  ],
  exports: [
    RefundService,
    CancellationService,
    FlightChangeService,
    ScheduleChangeService,
  ],
})
export class PostBookingModule {}
