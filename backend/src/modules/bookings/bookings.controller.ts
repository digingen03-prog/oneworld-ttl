import {
  Controller,
  Post,
  Get,
  Body,
  Param,
  Query,
  HttpCode,
  HttpStatus,
  UseGuards,
  Res,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiQuery, ApiBearerAuth } from '@nestjs/swagger';
import { FastifyReply } from 'fastify';
import { BookingsService } from './bookings.service';
import { EticketPdfService } from './eticket-pdf.service';
import {
  ValidatePassengersSchema,
  ValidatePassengersInput,
  CreateBookingDraftSchema,
  CreateBookingDraftInput,
  ConfirmBookingSchema,
  ConfirmBookingInput,
} from '../../common/validation';
import { UserRole } from '../../common/types';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { OptionalJwtAuthGuard } from '../../common/guards/optional-jwt-auth.guard';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';

@ApiTags('Flight Booking Engine')
@Controller('bookings')
export class BookingsController {
  constructor(
    private readonly bookingsService: BookingsService,
    private readonly eticketPdfService: EticketPdfService,
  ) {}

  @Get()
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'List bookings (strictly scoped to authenticated tenant or Super Admin)' })
  @ApiQuery({ name: 'businessAccountId', required: false })
  @ApiQuery({ name: 'status', required: false })
  async getBookings(
    @CurrentUser() user: any,
    @Query('businessAccountId') queryBusinessAccountId?: string,
    @Query('status') status?: string,
  ) {
    let effectiveBusinessAccountId = queryBusinessAccountId;
    let effectiveCustomerId: string | undefined;
    if (user?.role !== UserRole.SUPER_ADMIN) {
      if (user?.businessAccountId) {
        effectiveBusinessAccountId = user.businessAccountId;
      } else {
        effectiveBusinessAccountId = undefined;
        effectiveCustomerId = user?.customerId || undefined;
      }
    }
    return this.bookingsService.getBookings(
      {
        businessAccountId: effectiveBusinessAccountId,
        customerId: effectiveCustomerId,
        status,
      },
      user,
    );
  }

  @Post('validate')
  @UseGuards(OptionalJwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Validate passenger records against TBO and airline rules and re-verify live fare',
  })
  async validatePassengers(
    @Body(new ZodValidationPipe(ValidatePassengersSchema)) dto: ValidatePassengersInput,
    @CurrentUser() user?: any,
  ) {
    return this.bookingsService.validatePassengers(dto, user);
  }

  @Post('draft')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Create a persistent booking reservation draft in the database',
  })
  @ApiQuery({ name: 'businessAccountId', required: false })
  @ApiQuery({ name: 'pricingContext', required: false })
  async createDraft(
    @Body(new ZodValidationPipe(CreateBookingDraftSchema)) dto: CreateBookingDraftInput,
    @CurrentUser() user: any,
    @Query('businessAccountId') queryBusinessAccountId?: string,
    @Query('pricingContext') queryPricingContext?: string,
  ) {
    const effectiveBusinessAccountId =
      user?.role === UserRole.SUPER_ADMIN ? queryBusinessAccountId : user?.businessAccountId || undefined;
    const effectivePricingContext =
      user?.role === UserRole.SUPER_ADMIN ? queryPricingContext : undefined;
    const customerUserId = user?.id;

    return effectivePricingContext
      ? this.bookingsService.createDraftBooking(
          dto,
          customerUserId,
          effectiveBusinessAccountId,
          user,
          effectivePricingContext,
        )
      : this.bookingsService.createDraftBooking(
          dto,
          customerUserId,
          effectiveBusinessAccountId,
          user,
        );
  }

  @Post('confirm')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Final review, payment settlement, and provider ticketing execution',
  })
  async confirmBooking(
    @Body(new ZodValidationPipe(ConfirmBookingSchema)) dto: ConfirmBookingInput,
    @CurrentUser() user: any,
  ) {
    return this.bookingsService.confirmAndIssueBooking(dto, user);
  }

  @Get(':reference/eticket-pdf')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Download branded E-Ticket PDF for confirmed and ticketed bookings only',
  })
  async downloadEticketPdf(
    @Param('reference') reference: string,
    @CurrentUser() user: any,
    @Res() reply: FastifyReply,
  ) {
    const result = await this.eticketPdfService.generatePdfForBooking(reference, user);
    reply
      .header('Content-Type', result.contentType)
      .header('Content-Disposition', `attachment; filename="${result.filename}"`)
      .header('Cache-Control', 'private, no-store, max-age=0')
      .header('X-Content-Type-Options', 'nosniff')
      .send(result.buffer);
  }

  @Get(':reference')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Retrieve booking details by human-readable booking reference',
  })
  async getBooking(@Param('reference') reference: string, @CurrentUser() user: any) {
    return this.bookingsService.getBookingByReference(reference, user);
  }

  @Post(':id/cancel')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Cancel booking and release wallet reservation safely' })
  async cancelBooking(
    @Param('id') id: string,
    @CurrentUser() user: any,
    @Body() body?: { reason?: string },
  ) {
    return this.bookingsService.cancelBooking(id, body?.reason, user);
  }

  @Post(':id/reconcile')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Super Admin: Reconcile booking status with TBO provider' })
  async reconcileBooking(@Param('id') id: string, @CurrentUser() user: any) {
    return this.bookingsService.reconcileBooking(id, user?.id);
  }
}
