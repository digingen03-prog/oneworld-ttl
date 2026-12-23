import { Module, forwardRef } from '@nestjs/common';
import { AdminService } from './admin.service';
import { PlatformSettingsService } from './platform-settings.service';
import { AdminController } from './admin.controller';
import { PrismaModule } from '../../database/prisma.module';
import { PaymentsModule } from '../payments/payments.module';

@Module({
  imports: [PrismaModule, forwardRef(() => PaymentsModule)],
  controllers: [AdminController],
  providers: [AdminService, PlatformSettingsService],
  exports: [AdminService, PlatformSettingsService],
})
export class AdminModule {}
