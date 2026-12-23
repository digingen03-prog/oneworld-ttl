import { Module } from '@nestjs/common';
import { FinancialLedgerService } from './financial-ledger.service';
import { FinancialLedgerController } from './financial-ledger.controller';

@Module({
  controllers: [FinancialLedgerController],
  providers: [FinancialLedgerService],
  exports: [FinancialLedgerService],
})
export class FinancialLedgerModule {}
