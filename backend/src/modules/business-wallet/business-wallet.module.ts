import { Module } from '@nestjs/common';
import { BusinessWalletService } from './business-wallet.service';
import { BusinessWalletController } from './business-wallet.controller';
import { PrismaModule } from '../../database/prisma.module';
import { FinancialLedgerModule } from '../financial-ledger/financial-ledger.module';

@Module({
  imports: [PrismaModule, FinancialLedgerModule],
  controllers: [BusinessWalletController],
  providers: [BusinessWalletService],
  exports: [BusinessWalletService],
})
export class BusinessWalletModule {}
