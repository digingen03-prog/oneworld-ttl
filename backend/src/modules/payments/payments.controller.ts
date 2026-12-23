import {
  Controller,
  Post,
  Get,
  UseGuards,
  HttpCode,
  HttpStatus,
  NotImplementedException,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../database/prisma.service';

@ApiTags('Payments & Historical Records')
@Controller('payments')
export class PaymentsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('config-status')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Online payment gateway is disabled in current scope' })
  getGatewayConfigStatus() {
    return {
      provider: 'NONE',
      enabled: false,
      liveConfigured: false,
      webhookVerificationConfigured: false,
      mode: 'DISABLED',
    };
  }

  @Get('my')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List authenticated customer payment and refund history' })
  async getMyPayments(@CurrentUser() user: any) {
    const whereBooking: any =
      user.role === 'SUPER_ADMIN'
        ? {}
        : {
            OR: [
              ...(user.customerId ? [{ customerId: user.customerId }] : []),
              ...(user.businessAccountId ? [{ businessAccountId: user.businessAccountId }] : []),
            ],
          };

    const payments = await this.prisma.payment.findMany({
      where: { booking: whereBooking },
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: {
        booking: {
          select: {
            bookingReference: true,
            origin: true,
            destination: true,
            departureDate: true,
            status: true,
            totalSellingPrice: true,
            currency: true,
          },
        },
        refunds: {
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            amount: true,
            status: true,
            gatewayRefundId: true,
            reason: true,
            processedAt: true,
            createdAt: true,
          },
        },
      },
    });

    return payments.map((p) => ({
      id: p.id,
      bookingReference: p.booking.bookingReference,
      route: `${p.booking.origin} → ${p.booking.destination}`,
      departureDate: p.booking.departureDate,
      bookingStatus: p.booking.status,
      amount: Number(p.amount),
      currency: p.currency,
      status: p.status,
      method: p.paymentMethod || 'ONLINE_GATEWAY',
      provider: p.paymentMethod || 'HISTORICAL',
      gatewayOrderId: p.gatewayOrderId,
      gatewayPaymentId: p.gatewayPaymentId,
      paidAt: p.status === 'SUCCESS' ? p.updatedAt : null,
      createdAt: p.createdAt,
      refunds: p.refunds.map((r) => ({
        id: r.id,
        amount: Number(r.amount),
        status: r.status,
        gatewayRefundId: r.gatewayRefundId,
        reason: r.reason,
        processedAt: r.processedAt,
        createdAt: r.createdAt,
      })),
    }));
  }

  @Post('orders')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.NOT_IMPLEMENTED)
  @ApiOperation({ summary: 'Online payment gateway order creation is disabled' })
  async createPaymentOrder() {
    throw new NotImplementedException(
      'Online payment gateway integration is not enabled for this platform.',
    );
  }

  @Post('verify')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.NOT_IMPLEMENTED)
  @ApiOperation({ summary: 'Online payment gateway verification is disabled' })
  async verifyPayment() {
    throw new NotImplementedException(
      'Online payment gateway integration is not enabled for this platform.',
    );
  }
}
