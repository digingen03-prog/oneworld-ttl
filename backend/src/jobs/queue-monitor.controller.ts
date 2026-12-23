import {
  Controller,
  Get,
  Post,
  Param,
  Body,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { UserRole } from '../common/types';
import { QueueMonitorService } from './queue-monitor.service';

@ApiTags('Admin — Background Queues & Workers')
@Controller('admin/queues')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.SUPER_ADMIN)
@ApiBearerAuth()
export class QueueMonitorController {
  constructor(private readonly queueMonitorService: QueueMonitorService) {}

  @Get('status')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Super Admin: Inspect BullMQ queue counts, stalled counts, and failed jobs' })
  async getQueuesStatus() {
    return this.queueMonitorService.getQueuesStatus();
  }

  @Post(':queueName/retry/:jobId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Super Admin: Safely retry a failed background job by ID' })
  async retryJob(@Param('queueName') queueName: string, @Param('jobId') jobId: string) {
    return this.queueMonitorService.retryFailedJob(queueName, jobId);
  }

  @Post('trigger/reconciliation')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Super Admin: Trigger an immediate pending booking reconciliation sweep' })
  async triggerReconciliation() {
    return this.queueMonitorService.triggerReconciliationSweep();
  }

  @Post('trigger/expired-cleanup')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Super Admin: Trigger an immediate expired draft reservation cleanup sweep' })
  async triggerExpiredCleanup(@Body() body?: { expiryMinutes?: number }) {
    return this.queueMonitorService.triggerExpiredCleanupSweep(body?.expiryMinutes);
  }

  @Post('trigger/cancellations')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Super Admin: Trigger pending cancellation reconciliation sweep' })
  async triggerCancellationReconciliation() {
    return this.queueMonitorService.triggerCancellationReconciliationSweep();
  }

  @Post('trigger/refunds')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Super Admin: Trigger pending refund reconciliation sweep' })
  async triggerRefundReconciliation() {
    return this.queueMonitorService.triggerRefundReconciliationSweep();
  }

  @Post('trigger/flight-changes')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Super Admin: Trigger pending flight change reconciliation sweep' })
  async triggerFlightChangeReconciliation() {
    return this.queueMonitorService.triggerFlightChangeReconciliationSweep();
  }

  @Post('trigger/schedule-changes')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Super Admin: Trigger airline schedule-change sync sweep' })
  async triggerScheduleChangeSync() {
    return this.queueMonitorService.triggerScheduleChangeSyncSweep();
  }

  @Post('trigger/notifications-retry')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Super Admin: Trigger failed notification retry sweep' })
  async triggerFailedNotificationRetry() {
    return this.queueMonitorService.triggerFailedNotificationRetrySweep();
  }
}
