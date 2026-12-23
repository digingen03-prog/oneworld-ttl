import {
  Controller,
  Get,
  Post,
  Patch,
  Param,
  Query,
  Body,
  UseGuards,
  Req,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { UserRole } from '../../common/types';
import {
  AdminCompleteFlightChangeSchema,
  AdminCompleteFlightChangeInput,
  AdminUpdateScheduleChangeSchema,
  AdminUpdateScheduleChangeInput,
  AdminRefundActionSchema,
  AdminRefundActionInput,
} from '../../common/validation';
import { PrismaService } from '../../database/prisma.service';
import { CancellationService } from './cancellation.service';
import { RefundService } from './refund.service';
import { FlightChangeService } from './flight-change.service';
import { ScheduleChangeService } from './schedule-change.service';

@Controller('admin/post-booking')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.SUPER_ADMIN)
export class AdminPostBookingController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cancellationService: CancellationService,
    private readonly refundService: RefundService,
    private readonly flightChangeService: FlightChangeService,
    private readonly scheduleChangeService: ScheduleChangeService,
  ) {}

  @Get('overview')
  async getOverview() {
    const [
      pendingCancellations,
      pendingRefunds,
      pendingFlightChanges,
      openScheduleChanges,
      failedOperations,
    ] = await Promise.all([
      this.prisma.cancellationRequest.count({
        where: { status: { in: ['REQUESTED', 'IN_PROGRESS', 'PENDING_VERIFICATION'] } },
      }),
      this.prisma.refund.count({
        where: { status: { in: ['REQUESTED', 'PROCESSING', 'PENDING', 'RECONCILIATION_REQUIRED'] } },
      }),
      this.prisma.flightChangeRequest.count({
        where: {
          status: {
            in: [
              'REQUESTED',
              'PAYMENT_PENDING',
              'IN_PROGRESS',
              'PENDING_VERIFICATION',
              'PENDING_ADMIN_ASSISTANCE',
            ],
          },
        },
      }),
      this.prisma.scheduleChange.count({
        where: { adminStatus: { in: ['OPEN', 'IN_PROGRESS', 'AWAITING_PROVIDER', 'ESCALATED'] } },
      }),
      this.prisma.refund.count({
        where: { status: { in: ['FAILED', 'RECONCILIATION_REQUIRED'] } },
      }),
    ]);

    return {
      pendingCancellations,
      pendingRefunds,
      pendingFlightChanges,
      openScheduleChanges,
      failedOperations,
    };
  }

  @Get('cancellations')
  async listCancellations(@Query('status') status?: string, @Query('limit') limit?: string) {
    const take = Math.min(100, Math.max(1, Number(limit) || 50));
    const items = await this.prisma.cancellationRequest.findMany({
      where: status ? { status: status as any } : undefined,
      include: {
        booking: {
          select: {
            bookingReference: true,
            tboPnr: true,
            status: true,
            businessAccount: { select: { name: true, type: true } },
            customer: { select: { firstName: true, lastName: true } },
          },
        },
        refunds: true,
      },
      orderBy: { createdAt: 'desc' },
      take,
    });

    return {
      items: items.map((item) => ({
        ...this.cancellationService.sanitizeCancellationRequest(item, true),
        bookingReference: item.booking?.bookingReference,
        tboPnr: item.booking?.tboPnr,
        bookingStatus: item.booking?.status,
        accountName:
          item.booking?.businessAccount?.name ||
          `${item.booking?.customer?.firstName || ''} ${item.booking?.customer?.lastName || ''}`.trim() ||
          'Individual',
        accountType: item.booking?.businessAccount?.type || 'INDIVIDUAL',
        refunds: (item.refunds || []).map((r) =>
          this.refundService.sanitizeRefundForUser(r, true),
        ),
      })),
    };
  }

  @Post('cancellations/:id/reconcile')
  async reconcileCancellation(@Param('id') id: string, @Req() req: any) {
    return this.cancellationService.reconcileCancellation(id, req.user?.id);
  }

  @Get('refunds')
  async listRefunds(@Query('status') status?: string, @Query('limit') limit?: string) {
    const take = Math.min(100, Math.max(1, Number(limit) || 50));
    const items = await this.prisma.refund.findMany({
      where: status ? { status } : undefined,
      include: {
        booking: {
          select: {
            bookingReference: true,
            tboPnr: true,
            businessAccount: { select: { name: true, type: true } },
            customer: { select: { firstName: true, lastName: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take,
    });

    return {
      items: items.map((item) => ({
        ...this.refundService.sanitizeRefundForUser(item, true),
        bookingReference: item.booking?.bookingReference,
        tboPnr: item.booking?.tboPnr,
        accountName:
          item.booking?.businessAccount?.name ||
          `${item.booking?.customer?.firstName || ''} ${item.booking?.customer?.lastName || ''}`.trim() ||
          'Individual',
        accountType: item.booking?.businessAccount?.type || 'INDIVIDUAL',
      })),
    };
  }

  @Post('refunds/:id/action')
  async handleRefundAction(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(AdminRefundActionSchema)) _dto: AdminRefundActionInput,
    @Req() req: any,
  ) {
    return this.refundService.reconcileRefund(id, req.user?.id);
  }

  @Get('flight-changes')
  async listFlightChanges(@Query('status') status?: string, @Query('limit') limit?: string) {
    const take = Math.min(100, Math.max(1, Number(limit) || 50));
    const items = await this.prisma.flightChangeRequest.findMany({
      where: status ? { status: status as any } : undefined,
      include: {
        booking: {
          select: {
            bookingReference: true,
            tboPnr: true,
            status: true,
            businessAccount: { select: { name: true, type: true } },
            customer: { select: { firstName: true, lastName: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take,
    });

    return {
      items: items.map((item) => ({
        ...this.flightChangeService.sanitizeFlightChangeRequest(item, true),
        bookingReference: item.booking?.bookingReference,
        tboPnr: item.booking?.tboPnr,
        bookingStatus: item.booking?.status,
        accountName:
          item.booking?.businessAccount?.name ||
          `${item.booking?.customer?.firstName || ''} ${item.booking?.customer?.lastName || ''}`.trim() ||
          'Individual',
        accountType: item.booking?.businessAccount?.type || 'INDIVIDUAL',
      })),
    };
  }

  @Post('flight-changes/:id/reconcile')
  async reconcileFlightChange(@Param('id') id: string) {
    return this.flightChangeService.reconcileFlightChange(id);
  }

  @Post('flight-changes/:id/complete')
  async completeFlightChange(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(AdminCompleteFlightChangeSchema))
    dto: AdminCompleteFlightChangeInput,
    @Req() req: any,
  ) {
    return this.flightChangeService.completeVerifiedFlightChange(id, dto, req.user.id);
  }

  @Get('schedule-changes')
  async listScheduleChanges(@Query('adminStatus') adminStatus?: string, @Query('limit') limit?: string) {
    const take = Math.min(100, Math.max(1, Number(limit) || 50));
    const items = await this.prisma.scheduleChange.findMany({
      where: adminStatus ? { adminStatus: adminStatus as any } : undefined,
      include: {
        booking: {
          select: {
            bookingReference: true,
            tboPnr: true,
            status: true,
            businessAccount: { select: { name: true, type: true } },
            customer: { select: { firstName: true, lastName: true } },
          },
        },
      },
      orderBy: { detectedAt: 'desc' },
      take,
    });

    return {
      items: items.map((item) => ({
        ...item,
        bookingReference: item.booking?.bookingReference,
        tboPnr: item.booking?.tboPnr,
        bookingStatus: item.booking?.status,
        accountName:
          item.booking?.businessAccount?.name ||
          `${item.booking?.customer?.firstName || ''} ${item.booking?.customer?.lastName || ''}`.trim() ||
          'Individual',
        accountType: item.booking?.businessAccount?.type || 'INDIVIDUAL',
      })),
    };
  }

  @Patch('schedule-changes/:id')
  async updateScheduleChange(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(AdminUpdateScheduleChangeSchema))
    dto: AdminUpdateScheduleChangeInput,
    @Req() req: any,
  ) {
    return this.scheduleChangeService.updateScheduleChangeAdmin(id, dto, req.user.id);
  }

  @Post('schedule-changes/sync')
  async triggerScheduleChangeSync() {
    return this.scheduleChangeService.syncUpcomingBookingsScheduleChanges(50);
  }
}
