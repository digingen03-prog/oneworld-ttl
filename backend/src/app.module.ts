import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { PrismaModule } from './database/prisma.module';
import { JobsModule } from './jobs/jobs.module';
import { HealthModule } from './health/health.module';
import { TboModule } from './integrations/tbo/tbo.module';
import { AuthModule } from './modules/auth/auth.module';
import { UsersModule } from './modules/users/users.module';
import { CustomersModule } from './modules/customers/customers.module';
import { BusinessAccountsModule } from './modules/business-accounts/business-accounts.module';
import { FlightsModule } from './modules/flights/flights.module';
import { BookingsModule } from './modules/bookings/bookings.module';
import { ProviderWalletModule } from './modules/provider-wallet/provider-wallet.module';
import { BusinessWalletModule } from './modules/business-wallet/business-wallet.module';
import { FinancialLedgerModule } from './modules/financial-ledger/financial-ledger.module';
import { PaymentsModule } from './modules/payments/payments.module';
import { PricingModule } from './modules/pricing/pricing.module';
import { AdminModule } from './modules/admin/admin.module';
import { ProfileModule } from './modules/profile/profile.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { PostBookingModule } from './modules/post-booking/post-booking.module';
import { ReportsModule } from './modules/reports/reports.module';
import { SupportModule } from './modules/support/support.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env', '../../.env'],
    }),
    ThrottlerModule.forRoot([
      {
        ttl: 60000,
        limit: 120, // 120 requests per minute default
      },
    ]),
    PrismaModule,
    JobsModule,
    HealthModule,
    TboModule,
    AuthModule,
    UsersModule,
    CustomersModule,
    BusinessAccountsModule,
    FlightsModule,
    BookingsModule,
    ProviderWalletModule,
    BusinessWalletModule,
    FinancialLedgerModule,
    PaymentsModule,
    PricingModule,
    AdminModule,
    ProfileModule,
    NotificationsModule,
    PostBookingModule,
    ReportsModule,
    SupportModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class AppModule {}
