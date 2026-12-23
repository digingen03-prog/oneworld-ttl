import { Controller, Post, Body, HttpCode, HttpStatus, UsePipes, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiQuery } from '@nestjs/swagger';
import { FlightsService } from './flights.service';
import {
  FlightSearchSchema,
  FlightSearchInput,
  FareRuleSchema,
  FareRuleInput,
  FareQuoteSchema,
  FareQuoteInput,
  SSRRequestSchema,
  SSRRequestInput,
} from '../../common/validation';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { OptionalJwtAuthGuard } from '../../common/guards/optional-jwt-auth.guard';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserRole } from '../../common/types';
import { CurrentUser } from '../../common/decorators/current-user.decorator';

@ApiTags('Flight Engine')
@Controller('flights')
@UseGuards(OptionalJwtAuthGuard)
export class FlightsController {
  constructor(private readonly flightsService: FlightsService) { }

  private sanitizeFareForRole(fare: any, isSuperAdmin: boolean) {
    if (!fare || isSuperAdmin) return fare;
    const {
      providerBase: _providerBase,
      markup: _markup,
      markupPercentage: _markupPercentage,
      ruleApplied: _ruleApplied,
      ...customerSafeFare
    } = fare;
    return customerSafeFare;
  }

  private sanitizeSearchResultForRole(result: any, isSuperAdmin: boolean) {
    if (!result || isSuperAdmin) return result;
    return {
      ...result,
      itineraries: Array.isArray(result.itineraries)
        ? result.itineraries.map((it: any) => ({
          ...it,
          fare: this.sanitizeFareForRole(it.fare, false),
        }))
        : [],
      returnItineraries: Array.isArray(result.returnItineraries)
        ? result.returnItineraries.map((it: any) => ({
          ...it,
          fare: this.sanitizeFareForRole(it.fare, false),
        }))
        : result.returnItineraries,
    };
  }

  @Post('search')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Search real-time flight availability via TBO API' })
  @ApiQuery({ name: 'businessAccountId', required: false })
  async search(
    @Body(new ZodValidationPipe(FlightSearchSchema)) dto: FlightSearchInput,
    @CurrentUser() user?: any,
    @Query('businessAccountId') queryBusinessAccountId?: string,
  ) {
    const isSuperAdmin = user?.role === 'SUPER_ADMIN';
    // Server-side derive account context
    let effectiveBusinessAccountId: string | undefined = undefined;
    let waiveMarkup = false;

    if (isSuperAdmin) {
      // Super Admin books directly at original provider fare (0% markup) unless explicitly booking on behalf of a B2B account
      effectiveBusinessAccountId = queryBusinessAccountId || undefined;
      waiveMarkup = !effectiveBusinessAccountId;
    } else if (user?.role === 'CUSTOMER') {
      // Customers cannot spoof businessAccountId; enforce token membership
      effectiveBusinessAccountId = user.businessAccountId || undefined;
    }

    const result = waiveMarkup
      ? await this.flightsService.searchFlights(dto, effectiveBusinessAccountId, {
        waiveMarkup: true,
      })
      : await this.flightsService.searchFlights(dto, effectiveBusinessAccountId);
    return this.sanitizeSearchResultForRole(result, isSuperAdmin);
  }

  @Post('admin/search')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Super Admin flight search (strictly authenticated): returns original provider base fare with 0% markup by default, retail customer markup when pricingContext=CUSTOMER, or contracted B2B markup when businessAccountId is selected',
  })
  @ApiQuery({ name: 'businessAccountId', required: false })
  @ApiQuery({ name: 'pricingContext', required: false })
  async adminSearch(
    @Body(new ZodValidationPipe(FlightSearchSchema)) dto: FlightSearchInput,
    @Query('businessAccountId') queryBusinessAccountId?: string,
    @Query('pricingContext') pricingContext?: string,
  ) {
    const effectiveBusinessAccountId = queryBusinessAccountId || undefined;
    const normalizedContext = (pricingContext || '').trim().toUpperCase();
    const waiveMarkup = !effectiveBusinessAccountId && normalizedContext !== 'CUSTOMER';
    return waiveMarkup
      ? this.flightsService.searchFlights(dto, undefined, { waiveMarkup: true })
      : this.flightsService.searchFlights(dto, effectiveBusinessAccountId);
  }

  @Post('fare-rules')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Retrieve fare rules and cancellation policy via TBO API' })
  async getFareRules(@Body(new ZodValidationPipe(FareRuleSchema)) dto: FareRuleInput) {
    return this.flightsService.getFareRules(dto);
  }

  @Post('fare-quote')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Revalidate live fare and check price changes via TBO API' })
  @ApiQuery({ name: 'businessAccountId', required: false })
  async getFareQuote(
    @Body(new ZodValidationPipe(FareQuoteSchema)) dto: FareQuoteInput,
    @CurrentUser() user?: any,
    @Query('businessAccountId') queryBusinessAccountId?: string,
  ) {
    const isSuperAdmin = user?.role === 'SUPER_ADMIN';
    let effectiveBusinessAccountId: string | undefined = undefined;
    let waiveMarkup = false;

    if (isSuperAdmin) {
      effectiveBusinessAccountId = queryBusinessAccountId || undefined;
      waiveMarkup = !effectiveBusinessAccountId;
    } else if (user?.role === 'CUSTOMER') {
      effectiveBusinessAccountId = user.businessAccountId || undefined;
    }

    const quote: any = waiveMarkup
      ? await this.flightsService.getFareQuote(dto, effectiveBusinessAccountId, {
        waiveMarkup: true,
      })
      : await this.flightsService.getFareQuote(dto, effectiveBusinessAccountId);
    if (!isSuperAdmin && quote) {
      return {
        ...quote,
        ...(quote.fare ? { fare: this.sanitizeFareForRole(quote.fare, false) } : {}),
        ...(quote.outboundQuote?.fare
          ? {
              outboundQuote: {
                ...quote.outboundQuote,
                fare: this.sanitizeFareForRole(quote.outboundQuote.fare, false),
              },
            }
          : {}),
        ...(quote.returnQuote?.fare
          ? {
              returnQuote: {
                ...quote.returnQuote,
                fare: this.sanitizeFareForRole(quote.returnQuote.fare, false),
              },
            }
          : {}),
      };
    }
    return quote;
  }

  @Post('ssr')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Retrieve available Special Service Requests (meals, baggage, seats) via TBO API' })
  @ApiResponse({
    status: 200,
    description: 'SSR options retrieved successfully',
  })
  async getSsr(@Body(new ZodValidationPipe(SSRRequestSchema)) dto: SSRRequestInput) {
    return this.flightsService.getSsr(dto.traceId, dto.resultIndex);
  }
}
