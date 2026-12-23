import {
  Controller,
  Get,
  Patch,
  Put,
  Param,
  Body,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { AdminService } from './admin.service';
import { PlatformSettingsService } from './platform-settings.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { UserRole } from '../../common/types';
import {
  UpdatePlatformSettingsSchema,
  UpdatePlatformSettingsInput,
} from '../../common/validation';

@ApiTags('Super Admin Operations & Reports')
@Controller('admin')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.SUPER_ADMIN)
@ApiBearerAuth()
export class AdminController {
  constructor(
    private readonly adminService: AdminService,
    private readonly platformSettingsService: PlatformSettingsService,
  ) {}

  @Get('platform-settings')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Super Admin: Retrieve platform settings (customer markup defaults, payment gateway configuration with masked secrets, and company/SME details)',
  })
  async getPlatformSettings() {
    return this.platformSettingsService.getSettings();
  }

  @Put('platform-settings')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Super Admin: Update platform settings (customer markup %, encrypted payment gateway credentials, and company/SME details)',
  })
  async updatePlatformSettings(
    @Body(new ZodValidationPipe(UpdatePlatformSettingsSchema))
    dto: UpdatePlatformSettingsInput,
    @CurrentUser() user: any,
  ) {
    return this.platformSettingsService.updateSettings(dto, user.id);
  }

  @Get('system-mode')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Super Admin: Read-only deployment environment and TBO ticketing mode' })
  async getSystemMode() {
    return this.adminService.getSystemTicketingMode();
  }

  @Get('dashboard-stats')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Super Admin: Real-time operational, booking, and financial matrix' })
  async getDashboardStats() {
    return this.adminService.getDashboardStats();
  }

  @Get('reports/bookings')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Super Admin: Bookings financial audit report' })
  async getBookingsReport() {
    return this.adminService.getBookingsReport();
  }

  @Get('reports/wallets')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Super Admin: Business wallets and allocations report' })
  async getWalletsReport() {
    return this.adminService.getWalletsReport();
  }

  @Get('reports/markup')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Super Admin: Gross flight markup revenue report' })
  async getMarkupReport() {
    return this.adminService.getMarkupRevenueReport();
  }

  @Get('provider-logs')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Super Admin: TBO provider request & error logs' })
  async getProviderLogs() {
    return this.adminService.getProviderLogs();
  }

  @Get('audit-logs')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Super Admin: Recent platform security and operational audit logs' })
  async getAuditLogs() {
    return this.adminService.getAuditLogs();
  }

  @Get('customers')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Super Admin: List all customer accounts across all tiers' })
  async getAllCustomers() {
    return this.adminService.getAllCustomers();
  }

  @Patch('customers/:userId/status')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Super Admin: Toggle customer account active or suspended state' })
  async toggleCustomerStatus(@Param('userId') userId: string) {
    return this.adminService.toggleCustomerStatus(userId);
  }
}
