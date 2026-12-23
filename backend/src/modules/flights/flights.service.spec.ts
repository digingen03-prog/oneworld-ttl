import { Test, TestingModule } from '@nestjs/testing';
import {
  BadRequestException,
  NotFoundException,
  GatewayTimeoutException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { FlightsService } from './flights.service';
import { TboClient } from '../../integrations/tbo/tbo.client';
import { PricingService } from '../pricing/pricing.service';
import { CabinClass, TripType } from '../../common/types';

describe('FlightsService', () => {
  let service: FlightsService;
  let tboClient: jest.Mocked<TboClient>;

  const mockTboSearchResponse = {
    Response: {
      ResponseStatus: 1,
      Error: { ErrorCode: 0, ErrorMessage: '' },
      TraceId: 'trace-test-uuid',
      Origin: 'DEL',
      Destination: 'BOM',
      Results: [
        [
          {
            ResultIndex: 'OB1[TBO]mock',
            IsLCC: true,
            AirlineCode: 'SG',
            Fare: {
              BaseFare: 2908,
              Tax: 999,
              OtherCharges: 1.77,
              PublishedFare: 3908.77,
              Currency: 'INR',
            },
            Segments: [
              [
                {
                  Airline: {
                    AirlineCode: 'SG',
                    AirlineName: 'SpiceJet',
                    FlightNumber: '612',
                  },
                  Origin: {
                    Airport: {
                      AirportCode: 'DEL',
                      AirportName: 'Indira Gandhi Airport',
                      Terminal: '3',
                    },
                    DepTime: '2026-11-26T19:20:00',
                  },
                  Destination: {
                    Airport: {
                      AirportCode: 'BOM',
                      AirportName: 'Chhatrapati Shivaji Airport',
                      Terminal: '2',
                    },
                    ArrTime: '2026-11-26T21:40:00',
                  },
                  Duration: 140,
                  Baggage: '15 Kg',
                  CabinBaggage: '7 Kg',
                },
              ],
            ],
          },
        ],
      ],
    },
  };

  beforeEach(async () => {
    const mockClient = {
      search: jest.fn().mockResolvedValue(mockTboSearchResponse),
      fareRule: jest.fn().mockResolvedValue({
        Response: {
          Error: { ErrorCode: 0, ErrorMessage: '' },
          FareRules: [
            {
              Airline: 'SG',
              FareBasisCode: 'USAV',
              FareRuleDetail: 'Cancellation fee applicable',
              DepartureTime: '2026-11-26T19:20:00',
              MiniFareRules: null,
            },
          ],
        },
      }),
      fareQuote: jest.fn().mockResolvedValue({
        Response: {
          ResponseStatus: 1,
          Error: { ErrorCode: 0, ErrorMessage: '' },
          IsPriceChanged: false,
          Results: {
            ResultIndex: 'OB1[TBO]mock',
            IsLCC: true,
            IsRefundable: false,
            Fare: {
              BaseFare: 2908,
              Tax: 999,
              OtherCharges: 1.77,
              PublishedFare: 3908.77,
              Currency: 'INR',
            },
            Segments: [
              [
                {
                  Airline: { AirlineCode: 'SG', AirlineName: 'SpiceJet', FlightNumber: '612' },
                  Origin: { Airport: { AirportCode: 'DEL' }, DepTime: '2026-11-26T19:20:00' },
                  Destination: { Airport: { AirportCode: 'BOM' }, ArrTime: '2026-11-26T21:40:00' },
                  Duration: 140,
                  Baggage: '15 Kg',
                },
              ],
            ],
            IsPanRequiredAtBook: false,
            IsPassportRequiredAtBook: false,
            GSTAllowed: true,
          },
        },
      }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        FlightsService,
        {
          provide: TboClient,
          useValue: mockClient,
        },
        {
          provide: PricingService,
          useValue: {
            calculatePrice: jest.fn().mockImplementation((params) => Promise.resolve({
              providerBaseFare: params.providerBaseFare,
              providerTaxes: params.providerTaxes,
              providerTotalFare: params.providerBaseFare + params.providerTaxes,
              markupPercentage: 0,
              markupAmount: 0,
              sellingPrice: params.providerBaseFare + params.providerTaxes,
              ruleApplied: 'DEFAULT',
              currency: 'INR',
            })),
          },
        },
      ],
    }).compile();

    service = module.get<FlightsService>(FlightsService);
    tboClient = module.get(TboClient);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('should throw BadRequestException if origin and destination are identical', async () => {
    await expect(
      service.searchFlights({
        tripType: TripType.ONE_WAY,
        origin: 'DEL',
        destination: 'DEL',
        departureDate: '2026-11-26',
        adults: 1,
        children: 0,
        infants: 0,
        cabinClass: CabinClass.ECONOMY,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('should throw BadRequestException if infants exceed adults', async () => {
    await expect(
      service.searchFlights({
        tripType: TripType.ONE_WAY,
        origin: 'DEL',
        destination: 'BOM',
        departureDate: '2026-11-26',
        adults: 1,
        children: 0,
        infants: 2,
        cabinClass: CabinClass.ECONOMY,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('should execute search and format results into standard flight itineraries', async () => {
    const res = await service.searchFlights({
      tripType: TripType.ONE_WAY,
      origin: 'DEL',
      destination: 'BOM',
      departureDate: '2026-11-26',
      adults: 1,
      children: 0,
      infants: 0,
      cabinClass: CabinClass.ECONOMY,
    });

    expect(tboClient.search).toHaveBeenCalledWith(
      expect.objectContaining({
        origin: 'DEL',
        destination: 'BOM',
        departureDate: '2026-11-26',
        adultCount: 1,
        childCount: 0,
        infantCount: 0,
        journeyType: 1,
      }),
      'redacted-logs',
    );

    expect(res.traceId).toBe('trace-test-uuid');
    expect(res.resultsCount).toBe(1);
    expect(res.itineraries.length).toBe(1);

    const it = res.itineraries[0];
    expect(it.airlineCode).toBe('SG');
    expect(it.airlineName).toBe('SpiceJet');
    expect(it.flightNumber).toBe('SG-612');
    expect(it.departure.airport).toBe('DEL');
    expect(it.arrival.airport).toBe('BOM');
    expect(it.durationMinutes).toBe(140);
    expect(it.stops).toBe(0);
    expect(it.fare.providerBase).toBe(2908);
    expect(it.fare.taxes).toBe(999);
    expect(it.fare.totalSellingPrice).toBe(3908.77);
    expect(it.fare.currency).toBe('INR');
  });

  it('should handle zero results gracefully without throwing', async () => {
    tboClient.search.mockResolvedValueOnce({
      Response: {
        ResponseStatus: 2,
        Error: { ErrorCode: 25, ErrorMessage: 'No result found' },
        TraceId: 'empty-trace',
        Results: null,
      },
    } as any);

    const res = await service.searchFlights({
      tripType: TripType.ONE_WAY,
      origin: 'DEL',
      destination: 'BOM',
      departureDate: '2026-11-26',
      adults: 1,
      children: 0,
      infants: 0,
      cabinClass: CabinClass.ECONOMY,
    });

    expect(res.resultsCount).toBe(0);
    expect(res.itineraries).toEqual([]);
  });

  it('should throw GatewayTimeoutException when provider times out', async () => {
    tboClient.search.mockRejectedValueOnce({
      code: 'ECONNABORTED',
      message: 'timeout of 60000ms exceeded',
    });

    await expect(
      service.searchFlights({
        tripType: TripType.ONE_WAY,
        origin: 'DEL',
        destination: 'BOM',
        departureDate: '2026-11-26',
        adults: 1,
        children: 0,
        infants: 0,
        cabinClass: CabinClass.ECONOMY,
      }),
    ).rejects.toThrow(GatewayTimeoutException);
  });

  it('should throw ServiceUnavailableException when provider encounters a generic error', async () => {
    tboClient.search.mockRejectedValueOnce(new Error('Network connectivity lost'));

    await expect(
      service.searchFlights({
        tripType: TripType.ONE_WAY,
        origin: 'DEL',
        destination: 'BOM',
        departureDate: '2026-11-26',
        adults: 1,
        children: 0,
        infants: 0,
        cabinClass: CabinClass.ECONOMY,
      }),
    ).rejects.toThrow(ServiceUnavailableException);
  });

  describe('getFareRules', () => {
    it('should retrieve and format fare rules successfully', async () => {
      const res = await service.getFareRules({
        traceId: 'mock-trace',
        resultIndex: 'OB1',
      });

      expect(res.traceId).toBe('mock-trace');
      expect(res.fareRules.length).toBe(1);
      expect(res.fareRules[0].fareBasisCode).toBe('USAV');
    });

    it('should throw NotFoundException when fare rules return non-zero error', async () => {
      (tboClient.fareRule as jest.Mock).mockResolvedValueOnce({
        Response: {
          Error: { ErrorCode: 12, ErrorMessage: 'Fare rule unavailable' },
          FareRules: null,
        },
      });

      await expect(
        service.getFareRules({
          traceId: 'mock-trace',
          resultIndex: 'OB1',
        }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('getFareQuote', () => {
    it('should retrieve and format fare quote successfully with price verification', async () => {
      const res = await service.getFareQuote({
        traceId: 'mock-trace',
        resultIndex: 'OB1',
      });

      expect(res.traceId).toBe('mock-trace');
      expect(res.isPriceChanged).toBe(false);
      expect(res.isLcc).toBe(true);
      expect(res.fare.totalSellingPrice).toBe(3908.77);
      expect(res.segments.length).toBe(1);
    });

    it('should throw BadRequestException when fare quote returns expired/unavailable status', async () => {
      (tboClient.fareQuote as jest.Mock).mockResolvedValueOnce({
        Response: {
          ResponseStatus: 2,
          Error: { ErrorCode: 22, ErrorMessage: 'Fare expired or seat unavailable' },
          Results: null,
        },
      });

      await expect(
        service.getFareQuote({
          traceId: 'mock-trace',
          resultIndex: 'OB1',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should combine outbound and return FareQuote results for split round-trip', async () => {
      (tboClient.fareQuote as jest.Mock)
        .mockResolvedValueOnce({
          Response: {
            ResponseStatus: 1,
            TraceId: 'rt-trace',
            IsPriceChanged: false,
            Results: {
              ResultIndex: 'OB1-CONFIRMED',
              IsLCC: true,
              ValidatingAirline: '6E',
              Fare: { Currency: 'INR', BaseFare: 3000, Tax: 800, PublishedFare: 3800 },
              Segments: [
                [
                  {
                    Airline: { AirlineCode: '6E', AirlineName: 'IndiGo', FlightNumber: '101' },
                    Origin: { Airport: { AirportCode: 'DEL', Terminal: '1' }, DepTime: '2026-12-18T08:00:00' },
                    Destination: { Airport: { AirportCode: 'BOM', Terminal: '2' }, ArrTime: '2026-12-18T10:15:00' },
                    Duration: 135,
                    TripIndicator: 1,
                  },
                ],
              ],
            },
          },
        })
        .mockResolvedValueOnce({
          Response: {
            ResponseStatus: 1,
            TraceId: 'rt-trace',
            IsPriceChanged: true,
            Results: {
              ResultIndex: 'IB1-CONFIRMED',
              IsLCC: false,
              ValidatingAirline: 'AI',
              Fare: { Currency: 'INR', BaseFare: 4000, Tax: 1000, PublishedFare: 5000 },
              Segments: [
                [
                  {
                    Airline: { AirlineCode: 'AI', AirlineName: 'Air India', FlightNumber: '802' },
                    Origin: { Airport: { AirportCode: 'BOM', Terminal: '2' }, DepTime: '2026-12-20T18:00:00' },
                    Destination: { Airport: { AirportCode: 'DEL', Terminal: '3' }, ArrTime: '2026-12-20T20:15:00' },
                    Duration: 135,
                    TripIndicator: 1,
                  },
                ],
              ],
            },
          },
        });

      const res: any = await service.getFareQuote({
        traceId: 'rt-trace',
        resultIndex: 'OB1',
        returnResultIndex: 'IB1',
      });

      expect(tboClient.fareQuote).toHaveBeenCalledTimes(2);
      expect(res.resultIndex).toBe('OB1-CONFIRMED');
      expect(res.returnResultIndex).toBe('IB1-CONFIRMED');
      expect(res.isPriceChanged).toBe(true);
      expect(res.fare.providerBase).toBe(7000);
      expect(res.fare.taxes).toBe(1800);
      expect(res.segments.length).toBe(2);
      expect(res.segments[0].tripIndicator).toBe(1);
      expect(res.segments[1].tripIndicator).toBe(2);
      expect(res.outboundQuote?.resultIndex).toBe('OB1-CONFIRMED');
      expect(res.returnQuote?.resultIndex).toBe('IB1-CONFIRMED');
    });

    it('should fail combined round-trip FareQuote if return leg is unavailable', async () => {
      (tboClient.fareQuote as jest.Mock)
        .mockResolvedValueOnce({
          Response: {
            ResponseStatus: 1,
            TraceId: 'rt-trace',
            IsPriceChanged: false,
            Results: {
              ResultIndex: 'OB1-CONFIRMED',
              IsLCC: true,
              ValidatingAirline: '6E',
              Fare: { Currency: 'INR', BaseFare: 3000, Tax: 800, PublishedFare: 3800 },
              Segments: [
                [
                  {
                    Airline: { AirlineCode: '6E', AirlineName: 'IndiGo', FlightNumber: '101' },
                    Origin: { Airport: { AirportCode: 'DEL' }, DepTime: '2026-12-18T08:00:00' },
                    Destination: { Airport: { AirportCode: 'BOM' }, ArrTime: '2026-12-18T10:15:00' },
                    Duration: 135,
                  },
                ],
              ],
            },
          },
        })
        .mockResolvedValueOnce({
          Response: {
            ResponseStatus: 2,
            Error: { ErrorCode: 22, ErrorMessage: 'Return fare expired' },
            Results: null,
          },
        });

      await expect(
        service.getFareQuote({
          traceId: 'rt-trace',
          resultIndex: 'OB1',
          returnResultIndex: 'IB1',
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('Round-Trip search mapping', () => {
    it('should map split round-trip Results[0] outbound and Results[1] return separately', async () => {
      (tboClient.search as jest.Mock).mockResolvedValueOnce({
        Response: {
          ResponseStatus: 1,
          TraceId: 'rt-split-trace',
          ResultRecommendationType: 1,
          Results: [
            [
              {
                ResultIndex: 'OB1[TBO]',
                IsLCC: true,
                ValidatingAirline: '6E',
                Fare: { Currency: 'INR', BaseFare: 5000, Tax: 1200, PublishedFare: 6200 },
                Segments: [
                  [
                    {
                      Airline: { AirlineCode: '6E', AirlineName: 'IndiGo', FlightNumber: '201' },
                      Origin: { Airport: { AirportCode: 'DEL' }, DepTime: '2026-12-18T09:00:00' },
                      Destination: { Airport: { AirportCode: 'BOM' }, ArrTime: '2026-12-18T11:10:00' },
                      Duration: 130,
                      TripIndicator: 1,
                    },
                  ],
                ],
              },
            ],
            [
              {
                ResultIndex: 'IB1[TBO]',
                IsLCC: false,
                ValidatingAirline: 'AI',
                Fare: { Currency: 'INR', BaseFare: 5500, Tax: 1300, PublishedFare: 6800 },
                Segments: [
                  [
                    {
                      Airline: { AirlineCode: 'AI', AirlineName: 'Air India', FlightNumber: '805' },
                      Origin: { Airport: { AirportCode: 'BOM' }, DepTime: '2026-12-20T19:00:00' },
                      Destination: { Airport: { AirportCode: 'DEL' }, ArrTime: '2026-12-20T21:15:00' },
                      Duration: 135,
                      TripIndicator: 1,
                    },
                  ],
                ],
              },
            ],
          ],
        },
      });

      const res = await service.searchFlights({
        tripType: TripType.ROUND_TRIP,
        origin: 'DEL',
        destination: 'BOM',
        departureDate: '2026-12-18',
        returnDate: '2026-12-20',
        adults: 2,
        children: 0,
        infants: 0,
        cabinClass: CabinClass.ECONOMY,
      });

      expect(res.tripType).toBe(TripType.ROUND_TRIP);
      expect(res.returnDate).toBe('2026-12-20');
      expect(res.itineraries).toHaveLength(1);
      expect(res.returnItineraries).toHaveLength(1);
      expect(res.itineraries[0].segments[0].tripIndicator).toBe(1);
      expect(res.returnItineraries![0].segments[0].tripIndicator).toBe(2);
      expect(res.itineraries[0].airlineCode).toBe('6E');
      expect(res.returnItineraries![0].airlineCode).toBe('AI');
    });

    it('should preserve returnLeg on combined international round-trip Results[0] offers', async () => {
      (tboClient.search as jest.Mock).mockResolvedValueOnce({
        Response: {
          ResponseStatus: 1,
          TraceId: 'rt-intl-trace',
          Results: [
            [
              {
                ResultIndex: 'OB1-INTL[TBO]',
                IsLCC: false,
                ValidatingAirline: 'EK',
                Fare: { Currency: 'INR', BaseFare: 30000, Tax: 8000, PublishedFare: 38000 },
                Segments: [
                  [
                    {
                      Airline: { AirlineCode: 'EK', AirlineName: 'Emirates', FlightNumber: '511' },
                      Origin: { Airport: { AirportCode: 'DEL' }, DepTime: '2026-12-18T04:00:00' },
                      Destination: { Airport: { AirportCode: 'DXB' }, ArrTime: '2026-12-18T06:30:00' },
                      Duration: 240,
                      TripIndicator: 1,
                    },
                  ],
                  [
                    {
                      Airline: { AirlineCode: 'EK', AirlineName: 'Emirates', FlightNumber: '512' },
                      Origin: { Airport: { AirportCode: 'DXB' }, DepTime: '2026-12-20T22:00:00' },
                      Destination: { Airport: { AirportCode: 'DEL' }, ArrTime: '2026-12-21T02:45:00' },
                      Duration: 195,
                      TripIndicator: 2,
                    },
                  ],
                ],
              },
            ],
          ],
        },
      });

      const res = await service.searchFlights({
        tripType: TripType.ROUND_TRIP,
        origin: 'DEL',
        destination: 'DXB',
        departureDate: '2026-12-18',
        returnDate: '2026-12-20',
        adults: 2,
        children: 0,
        infants: 0,
        cabinClass: CabinClass.ECONOMY,
      });

      expect(res.itineraries).toHaveLength(1);
      expect(res.itineraries[0].isCombinedRoundTrip).toBe(true);
      expect(res.itineraries[0].returnLeg?.departure.airport).toBe('DXB');
      expect(res.itineraries[0].returnLeg?.arrival.airport).toBe('DEL');
      expect(res.itineraries[0].segments).toHaveLength(2);
      expect(res.itineraries[0].segments[0].tripIndicator).toBe(1);
      expect(res.itineraries[0].segments[1].tripIndicator).toBe(2);
    });

    it('should return empty itineraries and providerMessage instead of dev mocks on ErrorCode 25', async () => {
      (tboClient.search as jest.Mock).mockResolvedValueOnce({
        Response: {
          ResponseStatus: 2,
          Error: { ErrorCode: 25, ErrorMessage: 'No result found' },
          TraceId: 'rt-empty-trace',
          Results: null,
        },
      });

      const res = await service.searchFlights({
        tripType: TripType.ROUND_TRIP,
        origin: 'DEL',
        destination: 'BOM',
        departureDate: '2026-12-11',
        returnDate: '2026-12-13',
        adults: 2,
        children: 0,
        infants: 0,
        cabinClass: CabinClass.ECONOMY,
      });

      expect(res.itineraries).toHaveLength(0);
      expect(res.returnItineraries).toHaveLength(0);
      expect(res.providerMessage).toContain('No result found');
    });

    it('should preserve PublishedFare supplier surcharges, FareInclusions refundability, and MiniFareRules across multi-fare options', async () => {
      const makeSg612 = (overrides: any) => ({
        ResultIndex: overrides.ResultIndex,
        Source: overrides.Source,
        IsLCC: true,
        IsRefundable: true,
        FareClassification: { Type: overrides.FareType },
        FareInclusions: overrides.FareInclusions || [],
        MiniFareRules: overrides.MiniFareRules || [],
        FareRules: [{ FareBasisCode: overrides.FareBasisCode, Origin: 'DEL', Destination: 'BOM', Airline: 'SG' }],
        Fare: {
          BaseFare: overrides.BaseFare,
          Tax: overrides.Tax,
          OtherCharges: overrides.OtherCharges,
          PublishedFare: overrides.PublishedFare,
          OfferedFare: overrides.PublishedFare,
          Currency: 'INR',
        },
        Segments: [
          [
            {
              Airline: { AirlineCode: 'SG', AirlineName: 'SpiceJet', FlightNumber: '612', FareClass: overrides.FareClass },
              Origin: { Airport: { AirportCode: 'DEL' }, DepTime: '2026-12-25T19:20:00' },
              Destination: { Airport: { AirportCode: 'BOM' }, ArrTime: '2026-12-25T21:40:00' },
              Duration: 140,
              Baggage: overrides.Baggage ?? '15 KG',
              CabinBaggage: '7KG (7 KG X 1 pcs)',
              SupplierFareClass: overrides.FareType,
              NoOfSeatAvailable: 1,
            },
          ],
        ],
      });

      (tboClient.search as jest.Mock).mockResolvedValueOnce({
        Response: {
          ResponseStatus: 1,
          TraceId: 'sg612-audit-trace',
          Results: [
            [
              makeSg612({
                ResultIndex: 'OB-SG-1',
                Source: 3,
                FareType: 'Spice Saver',
                FareClass: 'RS',
                FareBasisCode: 'USAV',
                BaseFare: 2908,
                Tax: 999,
                OtherCharges: 1.77,
                PublishedFare: 3908.77,
                MiniFareRules: [[
                  { Type: 'Cancellation', From: '0', To: '96', Details: 'INR 3950' },
                  { Type: 'Reissue', From: '0', To: '96', Details: 'INR 2950' },
                ]],
              }),
              makeSg612({
                ResultIndex: 'OB-SG-3',
                Source: 200,
                FareType: 'Inst_SeriesPurSAF',
                FareClass: 'U',
                FareBasisCode: 'USFH',
                BaseFare: 2224,
                Tax: 1520,
                OtherCharges: 354,
                PublishedFare: 4098,
                Baggage: null,
                FareInclusions: ['Non-Refundable', 'Non-Changeable'],
              }),
              makeSg612({
                ResultIndex: 'OB-SG-4',
                Source: 3,
                FareType: 'Corporate',
                FareClass: 'CP',
                FareBasisCode: 'UCRP',
                BaseFare: 3257,
                Tax: 1015,
                OtherCharges: 1.77,
                PublishedFare: 4273.77,
                MiniFareRules: [[
                  { Type: 'Cancellation', From: '4', To: '96', Details: 'INR 199' },
                  { Type: 'Reissue', From: '', To: '', Details: 'Nil' },
                ]],
              }),
              makeSg612({
                ResultIndex: 'OB-SG-6',
                Source: 28,
                FareType: 'Spice Saver',
                FareClass: 'RS',
                FareBasisCode: 'USAV',
                BaseFare: 2908,
                Tax: 999,
                OtherCharges: 177,
                PublishedFare: 4316.64,
              }),
            ],
          ],
        },
      });

      const res = await service.searchFlights({
        tripType: TripType.ONE_WAY,
        origin: 'DEL',
        destination: 'BOM',
        departureDate: '2026-12-25',
        adults: 1,
        children: 0,
        infants: 0,
        cabinClass: CabinClass.ECONOMY,
      });

      expect(res.itineraries).toHaveLength(4);
      // Option 3: FareInclusions Non-Refundable / Non-Changeable overrides IsRefundable=true
      const series = res.itineraries.find((i) => i.resultIndex === 'OB-SG-3')!;
      expect(series.refundable).toBe(false);
      expect(series.cancellationSummary).toContain('Non-Refundable');
      expect(series.dateChangeSummary).toBe('Non-Changeable');

      // Option 4: Corporate MiniFareRules accurately reflected
      const corp = res.itineraries.find((i) => i.resultIndex === 'OB-SG-4')!;
      expect(corp.cancellationSummary).toContain('INR 199');
      expect(corp.dateChangeSummary).toBe('Nil');

      // Option 6: Un-itemized PublishedFare surcharge (4316.64 vs 4084) captured in providerTotal
      const feed28 = res.itineraries.find((i) => i.resultIndex === 'OB-SG-6')!;
      expect(
        feed28.fare.providerBase + feed28.fare.taxes + (feed28.fare.otherCharges || 0),
      ).toBeCloseTo(4316.64, 2);
      expect(feed28.fare.totalSellingPrice).toBeCloseTo(4316.64, 2);
    });
  });
});
