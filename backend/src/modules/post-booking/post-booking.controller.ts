import {
  Controller,
  Get,
  Post,
  Param,
  Body,
  UseGuards,
  Req,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import {
  CancellationQuoteSchema,
  CancellationQuoteInput,
  ConfirmCancellationSchema,
  ConfirmCancellationInput,
  FlightChangeSearchSchema,
  FlightChangeSearchInput,
  FlightChangeQuoteSchema,
  FlightChangeQuoteInput,
  ConfirmFlightChangeSchema,
  ConfirmFlightChangeInput,
  ScheduleChangeDecisionSchema,
  ScheduleChangeDecisionInput,
} from '../../common/validation';
import { CancellationService } from './cancellation.service';
import { FlightChangeService } from './flight-change.service';
import { ScheduleChangeService } from './schedule-change.service';

@Controller('bookings/:reference')
@UseGuards(JwtAuthGuard)
export class PostBookingController {
  constructor(
    private readonly cancellationService: CancellationService,
    private readonly flightChangeService: FlightChangeService,
    private readonly scheduleChangeService: ScheduleChangeService,
  ) {}

  // ==========================================
  // CANCELLATION ENDPOINTS
  // ==========================================

  @Get('cancellation/eligibility')
  async getCancellationEligibility(
    @Param('reference') reference: string,
    @Req() req: any,
  ) {
    return this.cancellationService.checkEligibility(reference, req.user);
  }

  @Post('cancellation/quote')
  async getCancellationQuote(
    @Param('reference') reference: string,
    @Body(new ZodValidationPipe(CancellationQuoteSchema)) dto: CancellationQuoteInput,
    @Req() req: any,
  ) {
    return this.cancellationService.getCancellationQuote(reference, dto, req.user);
  }

  @Post('cancellation/confirm')
  async confirmCancellation(
    @Param('reference') reference: string,
    @Body(new ZodValidationPipe(ConfirmCancellationSchema)) dto: ConfirmCancellationInput,
    @Req() req: any,
  ) {
    return this.cancellationService.confirmCancellation(reference, dto, req.user);
  }

  // ==========================================
  // FLIGHT RESCHEDULING / CHANGE ENDPOINTS
  // ==========================================

  @Get('reschedule/eligibility')
  async getRescheduleEligibility(
    @Param('reference') reference: string,
    @Req() req: any,
  ) {
    return this.flightChangeService.checkEligibility(reference, req.user);
  }

  @Post('reschedule/search')
  async searchAlternativeFlights(
    @Param('reference') reference: string,
    @Body(new ZodValidationPipe(FlightChangeSearchSchema)) dto: FlightChangeSearchInput,
    @Req() req: any,
  ) {
    return this.flightChangeService.searchAlternatives(reference, dto, req.user);
  }

  @Post('reschedule/quote')
  async quoteFlightChange(
    @Param('reference') reference: string,
    @Body(new ZodValidationPipe(FlightChangeQuoteSchema)) dto: FlightChangeQuoteInput,
    @Req() req: any,
  ) {
    return this.flightChangeService.quoteFlightChange(reference, dto, req.user);
  }

  @Post('reschedule/:requestId/confirm')
  async confirmFlightChange(
    @Param('reference') reference: string,
    @Param('requestId') requestId: string,
    @Body(new ZodValidationPipe(ConfirmFlightChangeSchema)) dto: ConfirmFlightChangeInput,
    @Req() req: any,
  ) {
    return this.flightChangeService.confirmFlightChange(reference, requestId, dto, req.user);
  }

  // ==========================================
  // AIRLINE SCHEDULE CHANGE CUSTOMER DECISION
  // ==========================================

  @Post('schedule-changes/:scheduleChangeId/decision')
  async submitScheduleChangeDecision(
    @Param('reference') reference: string,
    @Param('scheduleChangeId') scheduleChangeId: string,
    @Body(new ZodValidationPipe(ScheduleChangeDecisionSchema))
    dto: ScheduleChangeDecisionInput,
    @Req() req: any,
  ) {
    return this.scheduleChangeService.recordCustomerDecision(
      reference,
      scheduleChangeId,
      dto,
      req.user,
    );
  }
}
