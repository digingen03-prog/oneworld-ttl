import {
  Injectable,
  BadRequestException,
  NotFoundException,
  GatewayTimeoutException,
  ServiceUnavailableException,
  Logger,
  Optional,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { TboClient } from '../../integrations/tbo/tbo.client';
import { PricingService } from '../pricing/pricing.service';
import { PrismaService } from '../../database/prisma.service';
import { FlightSearchInput, FareRuleInput, FareQuoteInput } from '../../common/validation';
import { CabinClass, TripType } from '../../common/types';

const DEFAULT_OFFER_TTL_MINUTES = parseInt(process.env.TBO_OFFER_TTL_MINUTES || '25', 10);

export interface FormattedFlightItinerary {
  resultIndex: string;
  traceId: string;
  tripIndicator?: 1 | 2;
  isCombinedRoundTrip?: boolean;
  airlineCode: string;
  airlineName: string;
  flightNumber: string;
  isLcc: boolean;
  refundable: boolean;
  fareClassification?: string | null;
  fareClass?: string | null;
  fareBasisCode?: string | null;
  fareInclusions?: string[];
  isFreeMealAvailable?: boolean;
  seatsRemaining?: number | null;
  cancellationSummary?: string | null;
  dateChangeSummary?: string | null;
  supplierFeedId?: string | null;
  baggageAllowance?: string | null;
  cabinBaggage?: string | null;
  miniFareRules?: any[] | null;
  airlineRemark?: string | null;
  departure: {
    airport: string;
    airportName?: string;
    terminal?: string;
    time: string;
  };
  arrival: {
    airport: string;
    airportName?: string;
    terminal?: string;
    time: string;
  };
  durationMinutes: number;
  stops: number;
  returnLeg?: {
    airlineCode: string;
    airlineName: string;
    flightNumber: string;
    departure: {
      airport: string;
      airportName?: string;
      terminal?: string;
      time: string;
    };
    arrival: {
      airport: string;
      airportName?: string;
      terminal?: string;
      time: string;
    };
    durationMinutes: number;
    stops: number;
    segments: any[];
  };
  fare: {
    customerBaseFare?: number;
    providerBase: number;
    taxes: number;
    otherCharges?: number;
    markup: number;
    totalSellingPrice: number;
    currency: string;
  };
  segments: any[];
}

export interface FlightSearchResultResponse {
  traceId: string;
  resultsCount: number;
  returnResultsCount?: number;
  isCombinedRoundTrip?: boolean;
  origin: string;
  destination: string;
  departureDate: string;
  returnDate?: string | null;
  tripType: TripType;
  passengerSummary?: {
    adults: number;
    children: number;
    infants: number;
  };
  providerMessage?: string;
  itineraries: FormattedFlightItinerary[];
  returnItineraries?: FormattedFlightItinerary[];
}

@Injectable()
export class FlightsService {
  private readonly logger = new Logger(FlightsService.name);

  constructor(
    private readonly tboClient: TboClient,
    private readonly pricingService: PricingService,
    @Optional() private readonly prisma?: PrismaService,
  ) { }

  async searchFlights(
    dto: FlightSearchInput,
    businessAccountId?: string,
    options?: { waiveMarkup?: boolean },
  ): Promise<FlightSearchResultResponse> {
    const origin = dto.origin.trim().toUpperCase();
    const destination = dto.destination.trim().toUpperCase();

    if (origin === destination) {
      throw new BadRequestException('Origin and destination airports cannot be identical.');
    }

    if (dto.infants > dto.adults) {
      throw new BadRequestException('Infant count cannot exceed adult count.');
    }

    const isReturn = dto.tripType === TripType.ROUND_TRIP && !!dto.returnDate;

    // Map cabin class to TBO numeric code (1 = All, 2 = Economy, 3 = Premium Economy, 4 = Business, 6 = First)
    let tboCabinClass = 1;
    if (dto.cabinClass === CabinClass.ECONOMY) {
      tboCabinClass = 1; // 1 returns all available lowest economy and standard offers
    } else if (dto.cabinClass === CabinClass.PREMIUM_ECONOMY) {
      tboCabinClass = 3;
    } else if (dto.cabinClass === CabinClass.BUSINESS) {
      tboCabinClass = 4;
    } else if (dto.cabinClass === CabinClass.FIRST) {
      tboCabinClass = 6;
    }

    const tboParams = {
      origin,
      destination,
      departureDate: dto.departureDate,
      returnDate: isReturn ? (dto.returnDate as string) : undefined,
      adultCount: dto.adults,
      childCount: dto.children,
      infantCount: dto.infants,
      journeyType: (isReturn ? 2 : 1) as 1 | 2,
      cabinClass: tboCabinClass,
    };

    const backendStartTime = Date.now();
    const correlationId = randomUUID();

    this.logger.log(
      `[FlightSearch] [${correlationId}] Incoming flight search: ${origin} -> ${destination} on ${dto.departureDate} (${dto.adults}A, ${dto.children}C, ${dto.infants}I, journeyType: ${tboParams.journeyType}, cabin: ${dto.cabinClass})`,
    );

    let tboResponse: any;
    try {
      tboResponse = await this.tboClient.search(tboParams, 'redacted-logs');
    } catch (err: any) {
      const backendDurationMs = Date.now() - backendStartTime;
      const isTimeout = err.code === 'ECONNABORTED' || err.message?.includes('timeout');

      // Explicit opt-in dev fallback only when TBO is unreachable offline
      if (
        process.env.NODE_ENV === 'development' &&
        process.env.TBO_DEV_MOCK_FALLBACK === 'true' &&
        (isTimeout || err.code === 'ECONNREFUSED' || err.code === 'ENOTFOUND')
      ) {
        this.logger.warn(
          `[FlightSearch] [${correlationId}] Live TBO unreachable (${err.message}). Serving explicit dev fallback flights for ${origin} -> ${destination} on ${dto.departureDate}`,
        );
        return this.getDevelopmentFallbackFlights(dto, origin, destination, businessAccountId, options);
      }

      if (isTimeout) {
        this.logger.warn(
          `[FlightSearch] [${correlationId}] Flight provider timed out after ${backendDurationMs}ms while searching ${origin} -> ${destination} on ${dto.departureDate}`,
        );
        throw new GatewayTimeoutException(
          'The flight booking provider timed out while searching for live availability for this departure date. Please retry your search or select an alternative travel date.',
        );
      }

      this.logger.error(
        `[FlightSearch] [${correlationId}] Flight provider request failed after ${backendDurationMs}ms: ${err.message}`,
        err.stack,
      );
      throw new ServiceUnavailableException(
        `Flight provider unavailable: ${err.message || 'Connection error'}`,
      );
    }
    const responseData = tboResponse?.Response;
    const traceId = responseData?.TraceId || '';
    const rawResults = responseData?.Results || [];

    if (!responseData || responseData.ResponseStatus !== 1 || !rawResults.length) {
      const providerMsg = responseData?.Error?.ErrorMessage || undefined;
      this.logger.warn(
        `TBO Search returned 0 flights or non-success status: [${responseData?.Error?.ErrorCode}] ${providerMsg || 'No results'}`,
      );
      return {
        traceId,
        resultsCount: 0,
        ...(isReturn ? { returnResultsCount: 0 } : {}),
        origin,
        destination,
        departureDate: dto.departureDate,
        returnDate: dto.returnDate || null,
        tripType: dto.tripType,
        passengerSummary: {
          adults: dto.adults,
          children: dto.children,
          infants: dto.infants,
        },
        ...(providerMsg ? { providerMessage: providerMsg } : {}),
        itineraries: [],
        ...(isReturn ? { returnItineraries: [] } : {}),
      };
    }

    const outboundRaw = Array.isArray(rawResults[0]) ? rawResults[0] : [];
    const inboundRaw = Array.isArray(rawResults[1]) ? rawResults[1] : [];

    const mapFlight = async (flight: any, defaultTripIndicator: 1 | 2) => {
      try {
        return await this.mapTboFlightToItinerary(
          flight,
          traceId,
          defaultTripIndicator,
          businessAccountId,
          options,
        );
      } catch (e: any) {
        this.logger.warn(`Failed to map flight: ${e.message}`);
        return null;
      }
    };

    const itineraries = (
      await Promise.all(outboundRaw.map((f: any) => mapFlight(f, 1)))
    ).filter((it): it is FormattedFlightItinerary => it !== null);

    const hasCombinedRoundTrip = itineraries.some((it) => it.isCombinedRoundTrip);

    const mappedInbound = inboundRaw.length
      ? (await Promise.all(inboundRaw.map((f: any) => mapFlight(f, 2)))).filter(
        (it): it is FormattedFlightItinerary => it !== null,
      )
      : [];

    const returnItineraries =
      isReturn && !hasCombinedRoundTrip ? mappedInbound : mappedInbound.length ? mappedInbound : undefined;

    const backendDurationMs = Date.now() - backendStartTime;
    this.logger.log(
      `[FlightSearch] [${correlationId}] Completed in ${backendDurationMs}ms -> Mapped ${itineraries.length} outbound flights (and ${returnItineraries?.length || 0} inbound, combined=${hasCombinedRoundTrip}) for TraceId: ${traceId}`,
    );

    const allItineraries = [...itineraries, ...(returnItineraries || [])];
    if (traceId && allItineraries.length > 0) {
      await this.persistFlightSearchAndOffers({
        traceId,
        dto,
        origin,
        destination,
        businessAccountId,
        itineraries: allItineraries,
        rawResults: [...outboundRaw, ...inboundRaw],
      });
    }

    return {
      traceId,
      resultsCount: itineraries.length,
      ...(isReturn ? { returnResultsCount: returnItineraries?.length ?? 0 } : {}),
      ...(hasCombinedRoundTrip ? { isCombinedRoundTrip: true } : {}),
      origin,
      destination,
      departureDate: dto.departureDate,
      returnDate: dto.returnDate || null,
      tripType: dto.tripType,
      passengerSummary: {
        adults: dto.adults,
        children: dto.children,
        infants: dto.infants,
      },
      itineraries,
      returnItineraries,
    };
  }

  private async persistFlightSearchAndOffers(params: {
    traceId: string;
    dto: FlightSearchInput;
    origin: string;
    destination: string;
    businessAccountId?: string;
    itineraries: FormattedFlightItinerary[];
    rawResults?: any[];
  }) {
    if (!this.prisma?.flightSearch) {
      return;
    }

    try {
      const expiresAt = new Date(Date.now() + DEFAULT_OFFER_TTL_MINUTES * 60 * 1000);
      const departureDate = new Date(`${params.dto.departureDate}T00:00:00Z`);
      const returnDate = params.dto.returnDate
        ? new Date(`${params.dto.returnDate}T00:00:00Z`)
        : null;

      const rawByIndex = new Map<string, any>();
      for (const raw of params.rawResults || []) {
        if (raw?.ResultIndex) {
          rawByIndex.set(String(raw.ResultIndex), raw);
        }
      }

      const searchRecord = await this.prisma.flightSearch.upsert({
        where: { traceId: params.traceId },
        update: {
          businessAccountId: params.businessAccountId || null,
          expiresAt,
        },
        create: {
          traceId: params.traceId,
          businessAccountId: params.businessAccountId || null,
          tripType: params.dto.tripType as any,
          origin: params.origin,
          destination: params.destination,
          departureDate,
          returnDate,
          adults: params.dto.adults,
          children: params.dto.children,
          infants: params.dto.infants,
          cabinClass: params.dto.cabinClass as any,
          expiresAt,
        },
      });

      const seenIndexes = new Set<string>();
      const offerRows = [];
      for (const it of params.itineraries) {
        if (!it.resultIndex || seenIndexes.has(it.resultIndex)) continue;
        seenIndexes.add(it.resultIndex);
        const rawFlight = rawByIndex.get(it.resultIndex);
        const totalTaxes = Number(
          (Number(it.fare.taxes || 0) + Number(it.fare.otherCharges || 0)).toFixed(2),
        );

        offerRows.push({
          flightSearchId: searchRecord.id,
          resultIndex: it.resultIndex,
          isLcc: Boolean(it.isLcc),
          validatingAirline: (it.airlineCode || 'XX').slice(0, 3).toUpperCase(),
          baseFare: Number(it.fare.providerBase || 0),
          taxes: totalTaxes,
          markup: Number(it.fare.markup || 0),
          totalSellingPrice: Number(it.fare.totalSellingPrice || 0),
          currency: (it.fare.currency || 'INR').slice(0, 3).toUpperCase(),
          rawPayload: {
            resultIndex: it.resultIndex,
            traceId: params.traceId,
            tripIndicator: it.tripIndicator || 1,
            isCombinedRoundTrip: Boolean(it.isCombinedRoundTrip),
            airlineCode: it.airlineCode,
            airlineName: it.airlineName,
            flightNumber: it.flightNumber,
            isLcc: it.isLcc,
            refundable: it.refundable,
            origin: it.departure.airport,
            destination: it.arrival.airport,
            departureDate: params.dto.departureDate,
            returnDate: params.dto.returnDate || null,
            departure: it.departure,
            arrival: it.arrival,
            durationMinutes: it.durationMinutes,
            stops: it.stops,
            returnLeg: it.returnLeg || null,
            segments: it.segments,
            fare: it.fare,
            tboFare: rawFlight?.Fare || null,
            tboFareBreakdown: rawFlight?.FareBreakdown || null,
          } as any,
        });
      }

      if (offerRows.length > 0 && this.prisma.flightOffer?.createMany) {
        await this.prisma.flightOffer.createMany({
          data: offerRows,
          skipDuplicates: true,
        });
      }
    } catch (err: any) {
      this.logger.warn(
        `Non-fatal: failed to persist FlightSearch/Offers for TraceId=${params.traceId}: ${err?.message}`,
      );
    }
  }

  private extractProviderFareComponents(fare: any) {
    const baseFare = Number(fare?.BaseFare) || 0;
    const taxes = Number(fare?.Tax) || 0;
    const otherCharges = Number(fare?.OtherCharges) || 0;
    const itemizedTotal = Math.round((baseFare + taxes + otherCharges) * 100) / 100;
    const publishedFare = Number(fare?.PublishedFare) || 0;
    const unitemizedSupplierFees =
      publishedFare > itemizedTotal + 0.01
        ? Math.round((publishedFare - itemizedTotal) * 100) / 100
        : 0;
    const totalTax = Math.round((taxes + otherCharges + unitemizedSupplierFees) * 100) / 100;
    return {
      baseFare,
      taxes,
      otherCharges,
      unitemizedSupplierFees,
      totalTax,
    };
  }

  private summarizeMiniFareRuleType(rules: any[], ruleType: 'Cancellation' | 'Reissue'): string | null {
    const matching = rules.filter(
      (r) => String(r?.Type || '').toLowerCase() === ruleType.toLowerCase(),
    );
    if (matching.length === 0) return null;
    const formatted = matching
      .map((r) => {
        const details = String(r?.Details || '').trim();
        if (!details) return null;
        const from = r?.From !== undefined && r?.From !== '' ? `${r.From}h` : '';
        const to = r?.To !== undefined && r?.To !== '' ? `${r.To}h` : '+';
        const windowLabel = from ? ` (${from}–${to})` : '';
        return `${details}${windowLabel}`;
      })
      .filter(Boolean);
    return formatted.length > 0 ? formatted.join(' · ') : null;
  }

  private extractProviderFareMetadata(flight: any, firstSeg: any) {
    const rawInclusions = Array.isArray(flight?.FareInclusions)
      ? flight.FareInclusions
      : Array.isArray(flight?.FareInclusionsList)
        ? flight.FareInclusionsList.map((item: any) =>
          item?.Key && item?.Value ? `${item.Key} - ${item.Value}` : '',
        )
        : [];
    const fareInclusions: string[] = rawInclusions
      .map((v: any) => String(v || '').trim())
      .filter(Boolean);

    const hasNonRefundableInclusion = fareInclusions.some((item) =>
      /non[-\s]?refund/i.test(item),
    );
    const hasNonChangeableInclusion = fareInclusions.some((item) =>
      /non[-\s]?change/i.test(item),
    );
    const refundable =
      Boolean(flight?.IsRefundable ?? !(flight?.IsLCC ?? true)) && !hasNonRefundableInclusion;

    const flatMiniRules: any[] = Array.isArray(flight?.MiniFareRules)
      ? flight.MiniFareRules.flat().filter(Boolean)
      : [];

    const miniCancel = this.summarizeMiniFareRuleType(flatMiniRules, 'Cancellation');
    const miniReissue = this.summarizeMiniFareRuleType(flatMiniRules, 'Reissue');

    const cancellationSummary = hasNonRefundableInclusion
      ? 'Non-Refundable (No cancellation refund)'
      : miniCancel || (refundable ? 'Airline penalty applies (see Fare Rules)' : 'Non-Refundable');

    const dateChangeSummary = hasNonChangeableInclusion
      ? 'Non-Changeable'
      : miniReissue || 'Airline date-change fee + fare difference';

    const fareClassification =
      flight?.FareClassification?.Type ||
      firstSeg?.SupplierFareClass ||
      firstSeg?.FareClassification?.Type ||
      null;

    return {
      refundable,
      fareClassification,
      fareClass: firstSeg?.Airline?.FareClass || null,
      fareBasisCode: flight?.FareRules?.[0]?.FareBasisCode || null,
      fareInclusions,
      isFreeMealAvailable:
        Boolean(flight?.IsFreeMealAvailable) ||
        fareInclusions.some((i) => /meal\s*-\s*included/i.test(i)),
      seatsRemaining:
        typeof firstSeg?.NoOfSeatAvailable === 'number' ? firstSeg.NoOfSeatAvailable : null,
      miniFareRules: flatMiniRules.length > 0 ? flatMiniRules : null,
      cancellationSummary,
      dateChangeSummary,
      supplierFeedId: flight?.Source !== undefined && flight?.Source !== null ? String(flight.Source) : null,
    };
  }

  private mapTboLegSegments(
    legSegments: any[],
    defaultTripIndicator: 1 | 2,
    fallbackAirlineCode: string,
    fallbackAirlineName: string,
  ) {
    return legSegments.map((seg: any) => {
      const segAirlineCode = seg?.Airline?.AirlineCode || fallbackAirlineCode;
      const segAirlineName = seg?.Airline?.AirlineName || fallbackAirlineName;
      return {
        tripIndicator: (Number(seg?.TripIndicator) === 2 ? 2 : defaultTripIndicator) as 1 | 2,
        airlineCode: segAirlineCode,
        airlineName: segAirlineName,
        flightNumber: `${segAirlineCode}-${seg?.Airline?.FlightNumber || '101'}`,
        craft: seg?.Craft || 'Boeing / Airbus',
        originAirport: seg?.Origin?.Airport?.AirportCode || 'DEL',
        originAirportName: seg?.Origin?.Airport?.AirportName,
        originCityName: seg?.Origin?.Airport?.CityName,
        originTerminal: seg?.Origin?.Airport?.Terminal,
        destinationAirport: seg?.Destination?.Airport?.AirportCode || 'BOM',
        destinationAirportName: seg?.Destination?.Airport?.AirportName,
        destinationCityName: seg?.Destination?.Airport?.CityName,
        destinationTerminal: seg?.Destination?.Airport?.Terminal,
        departureTime: seg?.Origin?.DepTime || new Date().toISOString(),
        arrivalTime: seg?.Destination?.ArrTime || new Date().toISOString(),
        durationMinutes: Number(seg?.Duration) || 120,
        groundTime: Number(seg?.GroundTime) || 0,
        cabinClass: seg?.CabinClass ? String(seg.CabinClass) : undefined,
        baggageAllowance: seg?.Baggage || null,
        cabinBaggage: seg?.CabinBaggage || null,
      };
    });
  }

  private async mapTboFlightToItinerary(
    flight: any,
    traceId: string,
    defaultTripIndicator: 1 | 2 = 1,
    businessAccountId?: string,
    options?: { waiveMarkup?: boolean },
  ): Promise<FormattedFlightItinerary> {
    const rawSegments = flight?.Segments || [];
    let firstLegSegments: any[] = [];
    let secondLegSegments: any[] = [];
    if (Array.isArray(rawSegments)) {
      if (Array.isArray(rawSegments[0])) {
        firstLegSegments = rawSegments[0];
        if (rawSegments.length > 1 && Array.isArray(rawSegments[1])) {
          secondLegSegments = rawSegments[1];
        }
      } else {
        firstLegSegments = rawSegments;
      }
    }

    const firstSeg = firstLegSegments[0] || {};
    const lastSeg = firstLegSegments[firstLegSegments.length - 1] || firstSeg;

    const airlineCode = firstSeg.Airline?.AirlineCode || flight?.AirlineCode || 'XX';
    const airlineName =
      firstSeg.Airline?.AirlineName || flight?.AirlineName || this.getAirlineNameFallback(airlineCode);
    const flightNumber = `${airlineCode}-${firstSeg.Airline?.FlightNumber || '101'}`;

    const stops = Math.max(0, firstLegSegments.length - 1);
    const durationMinutes =
      Number(lastSeg.AccumulatedDuration) ||
      firstLegSegments.reduce((acc, s) => acc + (Number(s?.Duration) || 0), 0) ||
      120;

    const { baseFare, taxes, otherCharges, unitemizedSupplierFees, totalTax } =
      this.extractProviderFareComponents(flight?.Fare);
    const fareMeta = this.extractProviderFareMetadata(flight, firstSeg);

    const priceBreakdown = await this.pricingService.calculatePrice({
      businessAccountId,
      airlineCode,
      origin: firstSeg.Origin?.Airport?.AirportCode,
      destination: lastSeg.Destination?.Airport?.AirportCode,
      providerBaseFare: baseFare,
      providerTaxes: totalTax,
      waiveMarkup: options?.waiveMarkup,
    });

    const mappedFirstLeg = this.mapTboLegSegments(
      firstLegSegments,
      defaultTripIndicator,
      airlineCode,
      airlineName,
    );

    let returnLeg: FormattedFlightItinerary['returnLeg'] | undefined;
    let mappedSecondLeg: any[] = [];
    const isCombinedRoundTrip = secondLegSegments.length > 0;
    if (isCombinedRoundTrip) {
      const retFirstSeg = secondLegSegments[0] || {};
      const retLastSeg = secondLegSegments[secondLegSegments.length - 1] || retFirstSeg;
      const retAirlineCode = retFirstSeg.Airline?.AirlineCode || airlineCode;
      const retAirlineName =
        retFirstSeg.Airline?.AirlineName || this.getAirlineNameFallback(retAirlineCode);
      mappedSecondLeg = this.mapTboLegSegments(
        secondLegSegments,
        2,
        retAirlineCode,
        retAirlineName,
      );
      returnLeg = {
        airlineCode: retAirlineCode,
        airlineName: retAirlineName,
        flightNumber: `${retAirlineCode}-${retFirstSeg.Airline?.FlightNumber || '101'}`,
        departure: {
          airport: retFirstSeg.Origin?.Airport?.AirportCode || lastSeg.Destination?.Airport?.AirportCode || 'BOM',
          airportName: retFirstSeg.Origin?.Airport?.AirportName,
          terminal: retFirstSeg.Origin?.Airport?.Terminal,
          time: retFirstSeg.Origin?.DepTime || new Date().toISOString(),
        },
        arrival: {
          airport: retLastSeg.Destination?.Airport?.AirportCode || firstSeg.Origin?.Airport?.AirportCode || 'DEL',
          airportName: retLastSeg.Destination?.Airport?.AirportName,
          terminal: retLastSeg.Destination?.Airport?.Terminal,
          time: retLastSeg.Destination?.ArrTime || new Date().toISOString(),
        },
        durationMinutes:
          Number(retLastSeg.AccumulatedDuration) ||
          secondLegSegments.reduce((acc, s) => acc + (Number(s?.Duration) || 0), 0) ||
          120,
        stops: Math.max(0, secondLegSegments.length - 1),
        segments: mappedSecondLeg,
      };
    }

    return {
      resultIndex: flight?.ResultIndex,
      traceId,
      tripIndicator: isCombinedRoundTrip ? 1 : defaultTripIndicator,
      ...(isCombinedRoundTrip ? { isCombinedRoundTrip: true } : {}),
      airlineCode,
      airlineName,
      flightNumber,
      isLcc: flight?.IsLCC ?? true,
      refundable: fareMeta.refundable,
      fareClassification: fareMeta.fareClassification,
      fareClass: fareMeta.fareClass,
      fareBasisCode: fareMeta.fareBasisCode,
      fareInclusions: fareMeta.fareInclusions,
      isFreeMealAvailable: fareMeta.isFreeMealAvailable,
      seatsRemaining: fareMeta.seatsRemaining,
      cancellationSummary: fareMeta.cancellationSummary,
      dateChangeSummary: fareMeta.dateChangeSummary,
      supplierFeedId: fareMeta.supplierFeedId,
      baggageAllowance: firstSeg?.Baggage || null,
      cabinBaggage: firstSeg?.CabinBaggage || null,
      miniFareRules: fareMeta.miniFareRules,
      airlineRemark: flight?.AirlineRemark || null,
      departure: {
        airport: firstSeg.Origin?.Airport?.AirportCode || 'DEL',
        airportName: firstSeg.Origin?.Airport?.AirportName,
        terminal: firstSeg.Origin?.Airport?.Terminal,
        time: firstSeg.Origin?.DepTime || new Date().toISOString(),
      },
      arrival: {
        airport: lastSeg.Destination?.Airport?.AirportCode || 'BOM',
        airportName: lastSeg.Destination?.Airport?.AirportName,
        terminal: lastSeg.Destination?.Airport?.Terminal,
        time: lastSeg.Destination?.ArrTime || new Date().toISOString(),
      },
      durationMinutes,
      stops,
      ...(returnLeg ? { returnLeg } : {}),
      fare: {
        customerBaseFare: Math.max(
          0,
          Math.round((priceBreakdown.sellingPrice - totalTax) * 100) / 100,
        ),
        providerBase: baseFare,
        taxes: Math.round((taxes + unitemizedSupplierFees) * 100) / 100,
        otherCharges,
        markup: priceBreakdown.markupAmount,
        totalSellingPrice: priceBreakdown.sellingPrice,
        currency: flight?.Fare?.Currency || 'INR',
      },
      segments: [...mappedFirstLeg, ...mappedSecondLeg],
    };
  }

  private getAirlineNameFallback(code: string): string {
    const map: Record<string, string> = {
      SG: 'SpiceJet',
      '6E': 'IndiGo',
      AI: 'Air India',
      UK: 'Vistara',
      QP: 'Akasa Air',
      G8: 'Go First',
      I5: 'AirAsia India',
    };
    return map[code] || code;
  }

  private isDevMockEnabled(): boolean {
    return process.env.NODE_ENV === 'development' && process.env.TBO_DEV_MOCK_FALLBACK === 'true';
  }

  async getFareRules(dto: FareRuleInput) {
    const { traceId, resultIndex } = dto;
    this.logger.log(`Fetching Fare Rules for TraceId: ${traceId}, ResultIndex: ${resultIndex.slice(0, 20)}...`);

    if (traceId.startsWith('dev-mock-') && this.isDevMockEnabled()) {
      return {
        traceId,
        resultIndex,
        fareRules: [
          {
            airline: '6E',
            fareBasisCode: 'R0IP',
            fareRuleDetail: 'Standard cancellation: ₹3,000 penalty fee up to 2h before departure. Reissue permitted with fare difference.',
            origin: 'DEL',
            destination: 'BOM',
          },
        ],
      };
    }

    let response: any;
    try {
      response = await this.tboClient.fareRule(traceId, resultIndex, 'redacted-logs');
    } catch (err: any) {
      this.logger.error(`TBO FareRule failed: ${err.message}`, err.stack);
      if (err.code === 'ECONNABORTED' || err.message?.includes('timeout')) {
        throw new GatewayTimeoutException('Provider timed out retrieving fare rules. Please retry.');
      }
      throw new ServiceUnavailableException(`Unable to retrieve fare rules: ${err.message}`);
    }

    const data = response?.Response;
    if (!data || data.Error?.ErrorCode !== 0) {
      const errorMsg = data?.Error?.ErrorMessage || 'Fare rules unavailable for this selection.';
      this.logger.warn(`TBO FareRule non-success: [${data?.Error?.ErrorCode}] ${errorMsg}`);
      throw new NotFoundException(errorMsg);
    }

    const rules = (data.FareRules || []).map((r: any) => ({
      airline: r.Airline,
      fareBasisCode: r.FareBasisCode,
      fareRuleDetail: r.FareRuleDetail,
      departureTime: r.DepartureTime,
      returnDate: r.ReturnDate,
      origin: r.Origin,
      destination: r.Destination,
      miniFareRules: r.MiniFareRules || null,
    }));

    return {
      traceId,
      resultIndex,
      fareRules: rules,
    };
  }

  async getFareQuote(
    dto: FareQuoteInput,
    businessAccountId?: string,
    options?: { waiveMarkup?: boolean },
  ) {
    const { traceId, resultIndex, returnResultIndex } = dto;
    this.logger.log(
      `Fetching Fare Quote for TraceId: ${traceId}, ResultIndex: ${resultIndex.slice(0, 20)}...${returnResultIndex ? `, ReturnResultIndex: ${returnResultIndex.slice(0, 20)}...` : ''}`,
    );

    const requestedIndexes = returnResultIndex ? [resultIndex, returnResultIndex] : [resultIndex];

    // Verify persisted search context (ownership & expiration) when present
    if (this.prisma?.flightSearch) {
      const existingSearch = await this.prisma.flightSearch.findUnique({
        where: { traceId },
        include: {
          offers: {
            where: { resultIndex: { in: requestedIndexes } },
          },
        },
      });

      if (existingSearch) {
        if (existingSearch.expiresAt < new Date()) {
          throw new BadRequestException(
            'Your flight search session has expired. Please search again for updated fares.',
          );
        }
        if (
          existingSearch.businessAccountId &&
          businessAccountId &&
          existingSearch.businessAccountId !== businessAccountId
        ) {
          throw new BadRequestException(
            'Selected flight offer does not belong to your active business account session.',
          );
        }
        if (!(traceId.startsWith('dev-mock-') && this.isDevMockEnabled())) {
          const matchedSet = new Set(existingSearch.offers.map((o: any) => o.resultIndex));
          if (!matchedSet.has(resultIndex)) {
            throw new BadRequestException(
              'Selected outbound flight ResultIndex is invalid for this search TraceId.',
            );
          }
          if (returnResultIndex && !matchedSet.has(returnResultIndex)) {
            throw new BadRequestException(
              'Selected return flight ResultIndex is invalid for this search TraceId.',
            );
          }
        }
      }
    }

    if (traceId.startsWith('dev-mock-') && this.isDevMockEnabled()) {
      const obQuote = await this.getDevelopmentFareQuote(
        { traceId, resultIndex },
        businessAccountId,
        options,
      );
      if (!returnResultIndex) {
        return obQuote;
      }
      const ibQuote = await this.getDevelopmentFareQuote(
        { traceId, resultIndex: returnResultIndex },
        businessAccountId,
        options,
      );
      return this.combineRoundTripFareQuotes(obQuote, ibQuote);
    }

    const outboundQuote = await this.executeSingleFareQuote(
      traceId,
      resultIndex,
      1,
      'Outbound',
      businessAccountId,
      options,
    );

    if (!returnResultIndex) {
      return outboundQuote;
    }

    // Never assume outbound FareQuote success confirms the return leg
    const returnQuote = await this.executeSingleFareQuote(
      traceId,
      returnResultIndex,
      2,
      'Return',
      businessAccountId,
      options,
    );

    return this.combineRoundTripFareQuotes(outboundQuote, returnQuote);
  }

  private combineRoundTripFareQuotes(outboundQuote: any, returnQuote: any) {
    const round2 = (v: number) => Math.round((Number(v) || 0) * 100) / 100;
    const obFare = outboundQuote.fare || {};
    const ibFare = returnQuote.fare || {};

    const providerBase = round2(Number(obFare.providerBase || 0) + Number(ibFare.providerBase || 0));
    const taxes = round2(Number(obFare.taxes || 0) + Number(ibFare.taxes || 0));
    const otherCharges = round2(Number(obFare.otherCharges || 0) + Number(ibFare.otherCharges || 0));
    const bothFixedMarkup = obFare.markupType === 'FIXED' && ibFare.markupType === 'FIXED';
    const markup = bothFixedMarkup
      ? round2(Math.max(Number(obFare.markup || 0), Number(ibFare.markup || 0)))
      : round2(Number(obFare.markup || 0) + Number(ibFare.markup || 0));
    const totalSellingPrice = bothFixedMarkup
      ? round2(providerBase + taxes + markup)
      : round2(Number(obFare.totalSellingPrice || 0) + Number(ibFare.totalSellingPrice || 0));
    const customerBaseFare = Math.max(0, round2(totalSellingPrice - taxes));
    const providerTotal = providerBase + taxes;
    const markupPercentage = providerTotal > 0 ? round2((markup / providerTotal) * 100) : 0;

    const obSegments = (outboundQuote.segments || []).map((s: any) => ({ ...s, tripIndicator: 1 }));
    const ibSegments = (returnQuote.segments || []).map((s: any) => ({ ...s, tripIndicator: 2 }));

    return {
      traceId: outboundQuote.traceId,
      resultIndex: outboundQuote.resultIndex,
      returnResultIndex: returnQuote.resultIndex,
      isPriceChanged: Boolean(outboundQuote.isPriceChanged || returnQuote.isPriceChanged),
      isLcc: outboundQuote.isLcc,
      returnIsLcc: returnQuote.isLcc,
      refundable: Boolean(outboundQuote.refundable && returnQuote.refundable),
      airlineRemark: [outboundQuote.airlineRemark, returnQuote.airlineRemark]
        .filter(Boolean)
        .join(' | '),
      fare: {
        customerBaseFare,
        providerBase,
        taxes,
        otherCharges,
        markup,
        markupPercentage,
        totalSellingPrice,
        currency: obFare.currency || ibFare.currency || 'INR',
        taxBreakup: [...(obFare.taxBreakup || []), ...(ibFare.taxBreakup || [])],
        ruleApplied: [obFare.ruleApplied, ibFare.ruleApplied].filter(Boolean).join(' + '),
      },
      segments: [...obSegments, ...ibSegments],
      outboundQuote,
      returnQuote,
      passengerRequirements: {
        isPanRequiredAtBook: Boolean(
          outboundQuote.passengerRequirements?.isPanRequiredAtBook ||
          returnQuote.passengerRequirements?.isPanRequiredAtBook,
        ),
        isPanRequiredAtTicket: Boolean(
          outboundQuote.passengerRequirements?.isPanRequiredAtTicket ||
          returnQuote.passengerRequirements?.isPanRequiredAtTicket,
        ),
        isPassportRequiredAtBook: Boolean(
          outboundQuote.passengerRequirements?.isPassportRequiredAtBook ||
          returnQuote.passengerRequirements?.isPassportRequiredAtBook,
        ),
        isPassportRequiredAtTicket: Boolean(
          outboundQuote.passengerRequirements?.isPassportRequiredAtTicket ||
          returnQuote.passengerRequirements?.isPassportRequiredAtTicket,
        ),
        gstAllowed: Boolean(
          outboundQuote.passengerRequirements?.gstAllowed &&
          returnQuote.passengerRequirements?.gstAllowed,
        ),
      },
    };
  }

  private async executeSingleFareQuote(
    traceId: string,
    resultIndex: string,
    defaultTripIndicator: 1 | 2,
    legLabel: string,
    businessAccountId?: string,
    options?: { waiveMarkup?: boolean },
  ) {
    let response: any;
    try {
      response = await this.tboClient.fareQuote(traceId, resultIndex, 'redacted-logs');
    } catch (err: any) {
      this.logger.error(`TBO ${legLabel} FareQuote failed: ${err.message}`, err.stack);
      if (err.code === 'ECONNABORTED' || err.message?.includes('timeout')) {
        throw new GatewayTimeoutException(
          `Provider timed out revalidating ${legLabel.toLowerCase()} fare quote. Please retry.`,
        );
      }
      throw new ServiceUnavailableException(
        `Unable to revalidate ${legLabel.toLowerCase()} fare quote: ${err.message}`,
      );
    }

    const data = response?.Response;
    if (!data || data.ResponseStatus !== 1 || !data.Results) {
      const errorMsg =
        data?.Error?.ErrorMessage ||
        `Selected ${legLabel.toLowerCase()} flight is no longer available or fare expired.`;
      this.logger.warn(
        `TBO ${legLabel} FareQuote non-success: [${data?.Error?.ErrorCode}] ${errorMsg}`,
      );
      throw new BadRequestException(`${legLabel}: ${errorMsg}`);
    }

    const res = data.Results;
    const confirmedResultIndex = res.ResultIndex || resultIndex;
    const isPriceChanged = Boolean(data.IsPriceChanged);
    const fare = res.Fare || {};
    const { baseFare, otherCharges, totalTax } = this.extractProviderFareComponents(fare);
    const firstQuoteSeg = Array.isArray(res.Segments?.[0]) ? res.Segments[0][0] : res.Segments?.[0];
    const fareMeta = this.extractProviderFareMetadata(res, firstQuoteSeg);

    const segmentsMatrix: any[][] = Array.isArray(res.Segments) ? res.Segments : [];
    const mappedSegments: any[] = [];
    segmentsMatrix.forEach((leg, legIdx) => {
      const segs = Array.isArray(leg) ? leg : leg ? [leg] : [];
      const fallbackInd = (legIdx > 0 ? 2 : defaultTripIndicator) as 1 | 2;
      for (const seg of segs) {
        const ac = seg.Airline?.AirlineCode || 'XX';
        mappedSegments.push({
          tripIndicator: (Number(seg?.TripIndicator) === 2 ? 2 : fallbackInd) as 1 | 2,
          airlineCode: ac,
          airlineName: seg.Airline?.AirlineName || this.getAirlineNameFallback(ac),
          flightNumber: `${ac}-${seg.Airline?.FlightNumber || '101'}`,
          craft: seg.Craft || 'Boeing / Airbus',
          originAirport: seg.Origin?.Airport?.AirportCode,
          originAirportName: seg.Origin?.Airport?.AirportName,
          originTerminal: seg.Origin?.Airport?.Terminal,
          destinationAirport: seg.Destination?.Airport?.AirportCode,
          destinationAirportName: seg.Destination?.Airport?.AirportName,
          destinationTerminal: seg.Destination?.Airport?.Terminal,
          departureTime: seg.Origin?.DepTime,
          arrivalTime: seg.Destination?.ArrTime,
          durationMinutes: Number(seg.Duration) || 120,
          baggageAllowance: seg.Baggage || '15 Kg',
          cabinBaggage: seg.CabinBaggage || '7 Kg',
        });
      }
    });

    const firstLegSegments = mappedSegments.filter((s) => s.tripIndicator === defaultTripIndicator);
    const pricingOriginSeg = firstLegSegments[0] || mappedSegments[0];
    const pricingDestSeg =
      firstLegSegments[firstLegSegments.length - 1] || mappedSegments[mappedSegments.length - 1];

    const priceBreakdown = await this.pricingService.calculatePrice({
      businessAccountId,
      airlineCode: pricingOriginSeg?.airlineCode,
      origin: pricingOriginSeg?.originAirport,
      destination: pricingDestSeg?.destinationAirport,
      providerBaseFare: baseFare,
      providerTaxes: totalTax,
      waiveMarkup: options?.waiveMarkup,
    });

    const customerBaseFare = Math.max(
      0,
      Math.round((priceBreakdown.sellingPrice - totalTax) * 100) / 100,
    );

    // Persist authoritative FareQuote for downstream booking draft validation
    if (this.prisma?.fareQuote) {
      try {
        await this.prisma.fareQuote.create({
          data: {
            traceId,
            resultIndex: confirmedResultIndex,
            businessAccountId: businessAccountId || null,
            isPriceChanged,
            newFare: priceBreakdown.sellingPrice,
            currency: fare.Currency || 'INR',
            expiresAt: new Date(Date.now() + 20 * 60 * 1000),
            rawQuote: {
              traceId,
              resultIndex: confirmedResultIndex,
              isLcc: res.IsLCC ?? true,
              refundable: res.IsRefundable ?? !(res.IsLCC ?? true),
              providerBaseFare: baseFare,
              taxes: totalTax,
              otherCharges,
              markupAmount: priceBreakdown.markupAmount,
              sellingPrice: priceBreakdown.sellingPrice,
              currency: fare.Currency || 'INR',
              segments: mappedSegments,
              tboFare: fare,
              tboFareBreakdown: res.FareBreakdown || null,
            } as any,
          },
        });
      } catch (err: any) {
        this.logger.warn(`Non-fatal: failed to persist FareQuote: ${err?.message}`);
      }
    }

    return {
      traceId,
      resultIndex: confirmedResultIndex,
      isPriceChanged,
      isLcc: res.IsLCC ?? true,
      refundable: fareMeta.refundable,
      fareClassification: fareMeta.fareClassification,
      fareClass: fareMeta.fareClass,
      fareBasisCode: fareMeta.fareBasisCode,
      fareInclusions: fareMeta.fareInclusions,
      isFreeMealAvailable: fareMeta.isFreeMealAvailable,
      seatsRemaining: fareMeta.seatsRemaining,
      cancellationSummary: fareMeta.cancellationSummary,
      dateChangeSummary: fareMeta.dateChangeSummary,
      miniFareRules: fareMeta.miniFareRules,
      airlineRemark: res.AirlineRemark || '',
      fare: {
        customerBaseFare,
        providerBase: baseFare,
        taxes: totalTax,
        otherCharges,
        markup: priceBreakdown.markupAmount,
        markupType: priceBreakdown.markupType,
        markupPercentage: priceBreakdown.markupPercentage,
        totalSellingPrice: priceBreakdown.sellingPrice,
        currency: fare.Currency || 'INR',
        taxBreakup: fare.TaxBreakup || [],
        ruleApplied: priceBreakdown.ruleApplied,
      },
      segments: mappedSegments,
      passengerRequirements: {
        isPanRequiredAtBook: Boolean(res.IsPanRequiredAtBook),
        isPanRequiredAtTicket: Boolean(res.IsPanRequiredAtTicket),
        isPassportRequiredAtBook: Boolean(res.IsPassportRequiredAtBook),
        isPassportRequiredAtTicket: Boolean(res.IsPassportRequiredAtTicket),
        gstAllowed: Boolean(res.GSTAllowed),
      },
    };
  }

  async getSsr(traceId: string, resultIndex: string) {
    this.logger.log(`Fetching Special Service Requests (SSR) for ResultIndex: ${resultIndex}`);
    let response: any;
    try {
      response = await this.tboClient.ssr(traceId, resultIndex, 'redacted-logs');
    } catch (err: any) {
      this.logger.warn(`TBO SSR call failed or unsupported for this carrier: ${err.message}`);
      return {
        traceId,
        resultIndex,
        hasAncillaries: false,
        baggage: [],
        meals: [],
        seats: [],
        includedBaggage: { checkIn: '15 Kg', cabin: '7 Kg' },
      };
    }

    const data = response?.Response;
    if (!data || data.ResponseStatus !== 1) {
      return {
        traceId,
        resultIndex,
        hasAncillaries: false,
        baggage: [],
        meals: [],
        seats: [],
        includedBaggage: { checkIn: '15 Kg', cabin: '7 Kg' },
      };
    }

    const baggage = (data.Baggage?.[0] || data.Baggage || []).map((b: any) => ({
      code: b.Code,
      weight: b.Weight,
      price: b.Price || 0,
      description: b.Description || `${b.Weight} Kg Additional Baggage`,
    }));

    const meals = (data.MealDynamic?.[0] || data.Meal || []).map((m: any) => ({
      code: m.Code,
      description: m.Description || m.AirlineDescription || 'Standard Inflight Meal',
      price: m.Price || 0,
      airlineCode: m.AirlineCode,
    }));

    return {
      traceId,
      resultIndex,
      hasAncillaries: baggage.length > 0 || meals.length > 0,
      baggage,
      meals,
      seats: [],
      includedBaggage: { checkIn: '15 Kg', cabin: '7 Kg' },
    };
  }

  async getDevelopmentFallbackFlights(
    dto: FlightSearchInput,
    origin: string,
    destination: string,
    businessAccountId?: string,
    options?: { waiveMarkup?: boolean },
  ): Promise<FlightSearchResultResponse> {
    const traceId = `dev-mock-trace-${Date.now()}`;
    const carriers = [
      { code: '6E', name: 'IndiGo', flightNum: '6E-204', depTime: '06:00', arrTime: '08:15', isLcc: true, refundable: false, base: 3100, taxes: 980, duration: 135 },
      { code: 'AI', name: 'Air India', flightNum: 'AI-805', depTime: '09:30', arrTime: '11:45', isLcc: false, refundable: true, base: 4200, taxes: 1250, duration: 135 },
      { code: 'UK', name: 'Vistara', flightNum: 'UK-992', depTime: '14:00', arrTime: '16:10', isLcc: false, refundable: true, base: 4600, taxes: 1350, duration: 130 },
      { code: 'SG', name: 'SpiceJet', flightNum: 'SG-102', depTime: '19:15', arrTime: '21:30', isLcc: true, refundable: false, base: 2850, taxes: 890, duration: 135 },
    ];

    const itineraries = await Promise.all(
      carriers.map(async (c, idx) => {
        const priceBreakdown = await this.pricingService.calculatePrice({
          businessAccountId,
          airlineCode: c.code,
          origin,
          destination,
          providerBaseFare: c.base,
          providerTaxes: c.taxes,
          waiveMarkup: options?.waiveMarkup,
        });

        return {
          resultIndex: `OB${idx + 1}`,
          traceId,
          airlineCode: c.code,
          airlineName: c.name,
          flightNumber: c.flightNum,
          isLcc: c.isLcc,
          refundable: c.refundable,
          departure: {
            airport: origin,
            terminal: '3',
            time: `${dto.departureDate}T${c.depTime}:00`,
          },
          arrival: {
            airport: destination,
            terminal: '2',
            time: `${dto.departureDate}T${c.arrTime}:00`,
          },
          durationMinutes: c.duration,
          stops: 0,
          fare: {
            customerBaseFare: Math.max(
              0,
              Math.round((priceBreakdown.sellingPrice - c.taxes) * 100) / 100,
            ),
            providerBase: c.base,
            taxes: c.taxes,
            markup: priceBreakdown.markupAmount,
            totalSellingPrice: priceBreakdown.sellingPrice,
            currency: 'INR',
          },
          segments: [
            {
              airlineCode: c.code,
              airlineName: c.name,
              flightNumber: c.flightNum,
              craft: 'Airbus A320neo',
              originAirport: origin,
              destinationAirport: destination,
              departureTime: `${dto.departureDate}T${c.depTime}:00`,
              arrivalTime: `${dto.departureDate}T${c.arrTime}:00`,
              durationMinutes: c.duration,
              baggageAllowance: '15 Kg',
              cabinBaggage: '7 Kg',
            },
          ],
        };
      }),
    );

    await this.persistFlightSearchAndOffers({
      traceId,
      dto,
      origin,
      destination,
      businessAccountId,
      itineraries,
    });

    return {
      traceId,
      resultsCount: itineraries.length,
      origin,
      destination,
      departureDate: dto.departureDate,
      returnDate: dto.returnDate,
      tripType: dto.tripType,
      itineraries,
    };
  }

  async getDevelopmentFareQuote(
    dto: FareQuoteInput,
    businessAccountId?: string,
    options?: { waiveMarkup?: boolean },
  ) {
    // Look up persisted dev offer if available so selected flight matches
    let matchedOffer: any = null;
    if (this.prisma?.flightSearch) {
      const search = await this.prisma.flightSearch.findUnique({
        where: { traceId: dto.traceId },
        include: { offers: { where: { resultIndex: dto.resultIndex }, take: 1 } },
      });
      matchedOffer = search?.offers?.[0] || null;
    }

    const raw = (matchedOffer?.rawPayload as any) || null;
    const baseFare = matchedOffer ? Number(matchedOffer.baseFare) : 3100;
    const taxes = matchedOffer ? Number(matchedOffer.taxes) : 980;
    const airlineCode = raw?.airlineCode || '6E';
    const origin = raw?.origin || 'DEL';
    const destination = raw?.destination || 'BOM';

    const priceBreakdown = await this.pricingService.calculatePrice({
      businessAccountId,
      airlineCode,
      origin,
      destination,
      providerBaseFare: baseFare,
      providerTaxes: taxes,
      waiveMarkup: options?.waiveMarkup,
    });

    const customerBaseFare = Math.max(
      0,
      Math.round((priceBreakdown.sellingPrice - taxes) * 100) / 100,
    );

    const segments = raw?.segments || [
      {
        airlineCode: '6E',
        airlineName: 'IndiGo',
        flightNumber: '6E-204',
        craft: 'Airbus A320neo',
        originAirport: origin,
        destinationAirport: destination,
        departureTime: new Date().toISOString(),
        arrivalTime: new Date().toISOString(),
        durationMinutes: 135,
        baggageAllowance: '15 Kg',
        cabinBaggage: '7 Kg',
      },
    ];

    if (this.prisma?.fareQuote) {
      try {
        await this.prisma.fareQuote.create({
          data: {
            traceId: dto.traceId,
            resultIndex: dto.resultIndex,
            businessAccountId: businessAccountId || null,
            isPriceChanged: false,
            newFare: priceBreakdown.sellingPrice,
            currency: 'INR',
            expiresAt: new Date(Date.now() + 20 * 60 * 1000),
            rawQuote: {
              traceId: dto.traceId,
              resultIndex: dto.resultIndex,
              isLcc: matchedOffer?.isLcc ?? true,
              providerBaseFare: baseFare,
              taxes,
              markupAmount: priceBreakdown.markupAmount,
              sellingPrice: priceBreakdown.sellingPrice,
              currency: 'INR',
              segments,
            } as any,
          },
        });
      } catch {
        // non-fatal in tests
      }
    }

    return {
      traceId: dto.traceId,
      resultIndex: dto.resultIndex,
      isPriceChanged: false,
      isLcc: matchedOffer?.isLcc ?? true,
      refundable: raw?.refundable ?? false,
      airlineRemark: 'Development simulation fare quote',
      fare: {
        customerBaseFare,
        providerBase: baseFare,
        taxes,
        otherCharges: 0,
        markup: priceBreakdown.markupAmount,
        markupType: priceBreakdown.markupType,
        markupPercentage: priceBreakdown.markupPercentage,
        totalSellingPrice: priceBreakdown.sellingPrice,
        currency: 'INR',
        taxBreakup: [],
        ruleApplied: priceBreakdown.ruleApplied,
      },
      segments,
      passengerRequirements: {
        isPanRequiredAtBook: false,
        isPanRequiredAtTicket: false,
        isPassportRequiredAtBook: false,
        isPassportRequiredAtTicket: false,
        gstAllowed: true,
      },
    };
  }
}
