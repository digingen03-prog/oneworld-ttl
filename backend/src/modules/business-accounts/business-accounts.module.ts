import { Module } from '@nestjs/common';
import { BusinessAccountsService } from './business-accounts.service';
import { BusinessAccountsController } from './business-accounts.controller';
import { PrismaModule } from '../../database/prisma.module';
import { BusinessWalletModule } from '../business-wallet/business-wallet.module';

@Module({
  imports: [PrismaModule, BusinessWalletModule],
  controllers: [BusinessAccountsController],
  providers: [BusinessAccountsService],
  exports: [BusinessAccountsService],
})
export class BusinessAccountsModule {}
