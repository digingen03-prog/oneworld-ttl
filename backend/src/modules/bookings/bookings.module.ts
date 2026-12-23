import { Module, forwardRef } from '@nestjs/common';
import { BookingsController } from './bookings.controller';
import { BookingsService } from './bookings.service';
import { EticketPdfService } from './eticket-pdf.service';
import { TboModule } from '../../integrations/tbo/tbo.module';
import { BusinessWalletModule } from '../business-wallet/business-wallet.module';
import { PaymentsModule } from '../payments/payments.module';
import { PricingModule } from '../pricing/pricing.module';
import { ProfileModule } from '../profile/profile.module';

@Module({
  imports: [
    TboModule,
    BusinessWalletModule,
    forwardRef(() => PaymentsModule),
    PricingModule,
    ProfileModule,
  ],
  controllers: [BookingsController],
  providers: [BookingsService, EticketPdfService],
  exports: [BookingsService, EticketPdfService],
})
export class BookingsModule {}
