import { Module } from '@nestjs/common';
import { ProviderWalletService } from './provider-wallet.service';
import { ProviderWalletController } from './provider-wallet.controller';
import { PrismaModule } from '../../database/prisma.module';
import { FinancialLedgerModule } from '../financial-ledger/financial-ledger.module';

@Module({
  imports: [PrismaModule, FinancialLedgerModule],
  controllers: [ProviderWalletController],
  providers: [ProviderWalletService],
  exports: [ProviderWalletService],
})
export class ProviderWalletModule {}
