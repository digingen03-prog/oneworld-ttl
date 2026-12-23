import { Module, forwardRef } from '@nestjs/common';
import { PaymentsService } from './payments.service';
import { PaymentsController } from './payments.controller';
import { FinancialLedgerModule } from '../financial-ledger/financial-ledger.module';
import { BookingsModule } from '../bookings/bookings.module';

@Module({
  imports: [FinancialLedgerModule, forwardRef(() => BookingsModule)],
  controllers: [PaymentsController],
  providers: [PaymentsService],
  exports: [PaymentsService],
})
export class PaymentsModule {}
