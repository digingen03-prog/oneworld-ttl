import { Test, TestingModule } from '@nestjs/testing';
import { BookingsService } from './bookings.service';
import { PrismaService } from '../../database/prisma.service';
import { TboClient } from '../../integrations/tbo/tbo.client';
import { BusinessWalletService } from '../business-wallet/business-wallet.service';
import { PaymentsService } from '../payments/payments.service';
import { PricingService } from '../pricing/pricing.service';
import { EticketPdfService } from './eticket-pdf.service';
import { PassengerType } from '../../common/types';
import {
  ValidatePassengersSchema,
  PassengerSchema,
  BookingContactSchema,
} from '../../common/validation';
import { BadRequestException } from '@nestjs/common';

describe('BookingsService & Passenger Configurations (Phase C)', () => {
  let service: BookingsService;
  let prismaService: any;
  let tboClient: any;
  let walletService: any;
  let paymentsService: any;

  beforeEach(async () => {
    walletService = {
      reserveWalletBalance: jest.fn(),
      settleWalletReservation: jest.fn(),
      releaseWalletReservation: jest.fn(),
    };

    paymentsService = {
      createPaymentOrder: jest.fn(),
      settlePayment: jest.fn(),
    };

    prismaService = {
      customer: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'cust-1234',
          userId: 'user-1234',
          firstName: 'OneWorld',
          lastName: 'Traveler',
        }),
      },
      booking: {
        findUnique: jest.fn(),
      },
      $transaction: jest.fn().mockImplementation(async (callback) => {
        return callback({
          booking: {
            create: jest.fn().mockResolvedValue({
              id: 'book-uuid-1',
              bookingReference: 'BK-TEST-1234',
              status: 'DRAFT',
              origin: 'DEL',
              destination: 'BOM',
              totalSellingPrice: 3908.77,
              currency: 'INR',
              createdAt: new Date(),
            }),
          },
          bookingSegment: {
            create: jest.fn().mockResolvedValue({ id: 'seg-1' }),
          },
          passenger: {
            create: jest.fn().mockResolvedValue({ id: 'pax-1' }),
          },
          bookingPriceBreakdown: {
            create: jest.fn().mockResolvedValue({ id: 'breakdown-1' }),
          },
          bookingStatusHistory: {
            create: jest.fn().mockResolvedValue({ id: 'hist-1' }),
          },
        });
      }),
    };

    tboClient = {
      fareQuote: jest.fn().mockResolvedValue({
        Response: {
          ResponseStatus: 1,
          Results: {
            ResultIndex: 'OB3[TBO]',
            Fare: {
              PublishedFare: 3908.77,
              BaseFare: 2908,
              Tax: 999,
            },
          },
        },
      }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        BookingsService,
        { provide: PrismaService, useValue: prismaService },
        { provide: TboClient, useValue: tboClient },
        { provide: BusinessWalletService, useValue: walletService },
        { provide: PaymentsService, useValue: paymentsService },
        {
          provide: PricingService,
          useValue: {
            calculatePrice: jest.fn().mockImplementation((p) =>
              Promise.resolve({
                providerBaseFare: p.providerBaseFare,
                providerTaxes: p.providerTaxes,
                providerTotalFare: p.providerBaseFare + p.providerTaxes,
                markupPercentage: 0,
                markupAmount: 0,
                sellingPrice: p.providerBaseFare + p.providerTaxes,
                ruleApplied: 'DEFAULT',
                currency: 'INR',
              }),
            ),
          },
        },
        {
          provide: EticketPdfService,
          useValue: {
            assertBookingAccess: jest.fn(),
            buildBrandingSnapshot: jest.fn().mockReturnValue({ accountType: 'INDIVIDUAL' }),
          },
        },
      ],
    }).compile();

    service = module.get<BookingsService>(BookingsService);
  });

  describe('Configuration 1: 1 Adult', () => {
    it('should validate 1 Adult configuration successfully', async () => {
      const payload = {
        traceId: 'trace-test-1',
        resultIndex: 'OB3[TBO]',
        contact: {
          email: 'traveler1@example.com',
          countryCode: '+91',
          phone: '9876543210',
        },
        passengers: [
          {
            type: PassengerType.ADULT,
            title: 'MR' as const,
            firstName: 'Aarav',
            lastName: 'Sharma',
            gender: 'MALE' as const,
            dateOfBirth: '1990-05-15',
            isLead: true,
          },
        ],
        ssrSelections: [],
      };

      // 1. Zod schema validation
      const parseResult = ValidatePassengersSchema.safeParse(payload);
      expect(parseResult.success).toBe(true);

      // 2. Service execution
      const result = await service.validatePassengers(payload);
      expect(result.valid).toBe(true);
      expect(result.passengerCounts.adults).toBe(1);
      expect(result.passengerCounts.children).toBe(0);
      expect(result.passengerCounts.infants).toBe(0);
      expect(result.passengerCounts.total).toBe(1);
    });
  });

  describe('Configuration 2: 2 Adults', () => {
    it('should validate 2 Adults configuration successfully', async () => {
      const payload = {
        traceId: 'trace-test-2',
        resultIndex: 'OB3[TBO]',
        contact: {
          email: 'family@example.com',
          countryCode: '+91',
          phone: '9876543210',
        },
        passengers: [
          {
            type: PassengerType.ADULT,
            title: 'MR' as const,
            firstName: 'Aarav',
            lastName: 'Sharma',
            gender: 'MALE' as const,
            dateOfBirth: '1988-03-20',
            isLead: true,
          },
          {
            type: PassengerType.ADULT,
            title: 'MRS' as const,
            firstName: 'Pooja',
            lastName: 'Sharma',
            gender: 'FEMALE' as const,
            dateOfBirth: '1991-07-12',
            isLead: false,
          },
        ],
        ssrSelections: [],
      };

      const parseResult = ValidatePassengersSchema.safeParse(payload);
      expect(parseResult.success).toBe(true);

      const result = await service.validatePassengers(payload);
      expect(result.valid).toBe(true);
      expect(result.passengerCounts.adults).toBe(2);
      expect(result.passengerCounts.children).toBe(0);
      expect(result.passengerCounts.infants).toBe(0);
      expect(result.passengerCounts.total).toBe(2);
    });
  });

  describe('Configuration 3: 1 Adult + 1 Child', () => {
    it('should validate 1 Adult + 1 Child configuration successfully', async () => {
      const payload = {
        traceId: 'trace-test-3',
        resultIndex: 'OB3[TBO]',
        contact: {
          email: 'parent@example.com',
          countryCode: '+91',
          phone: '9876543210',
        },
        passengers: [
          {
            type: PassengerType.ADULT,
            title: 'MS' as const,
            firstName: 'Neha',
            lastName: 'Gupta',
            gender: 'FEMALE' as const,
            dateOfBirth: '1992-11-04',
            isLead: true,
          },
          {
            type: PassengerType.CHILD,
            title: 'MSTR' as const,
            firstName: 'Vivaan',
            lastName: 'Gupta',
            gender: 'MALE' as const,
            dateOfBirth: '2017-02-14',
            isLead: false,
          },
        ],
        ssrSelections: [],
      };

      const parseResult = ValidatePassengersSchema.safeParse(payload);
      expect(parseResult.success).toBe(true);

      const result = await service.validatePassengers(payload);
      expect(result.valid).toBe(true);
      expect(result.passengerCounts.adults).toBe(1);
      expect(result.passengerCounts.children).toBe(1);
      expect(result.passengerCounts.infants).toBe(0);
      expect(result.passengerCounts.total).toBe(2);
    });
  });

  describe('Configuration 4: 2 Adults + 1 Child + 1 Infant (TBO Mandatory Sample)', () => {
    it('should validate 2 Adults + 1 Child + 1 Infant with proper infant association', async () => {
      const payload = {
        traceId: 'trace-test-4',
        resultIndex: 'OB3[TBO]',
        contact: {
          email: 'sample@oneworldtours.example',
          countryCode: '+91',
          phone: '9999999999',
        },
        passengers: [
          {
            type: PassengerType.ADULT,
            title: 'MR' as const,
            firstName: 'Devendra',
            lastName: 'Kumar',
            gender: 'MALE' as const,
            dateOfBirth: '1985-01-10',
            isLead: true,
          },
          {
            type: PassengerType.ADULT,
            title: 'MRS' as const,
            firstName: 'Sunita',
            lastName: 'Kumar',
            gender: 'FEMALE' as const,
            dateOfBirth: '1987-04-25',
            isLead: false,
          },
          {
            type: PassengerType.CHILD,
            title: 'MISS' as const,
            firstName: 'Ananya',
            lastName: 'Kumar',
            gender: 'FEMALE' as const,
            dateOfBirth: '2016-08-15',
            isLead: false,
          },
          {
            type: PassengerType.INFANT,
            title: 'MSTR' as const,
            firstName: 'Reyansh',
            lastName: 'Kumar',
            gender: 'MALE' as const,
            dateOfBirth: '2025-06-01',
            associatedAdultIndex: 0, // Assigned to Lead Adult
            isLead: false,
          },
        ],
        ssrSelections: [],
      };

      const parseResult = ValidatePassengersSchema.safeParse(payload);
      expect(parseResult.success).toBe(true);

      const result = await service.validatePassengers(payload);
      expect(result.valid).toBe(true);
      expect(result.passengerCounts.adults).toBe(2);
      expect(result.passengerCounts.children).toBe(1);
      expect(result.passengerCounts.infants).toBe(1);
      expect(result.passengerCounts.total).toBe(4);
    });

    it('should reject when an infant has no accompanying adult', async () => {
      const payload = {
        traceId: 'trace-test-inv',
        resultIndex: 'OB3[TBO]',
        contact: {
          email: 'lead@example.com',
          countryCode: '+91',
          phone: '9876543210',
        },
        passengers: [
          {
            type: PassengerType.ADULT,
            title: 'MR' as const,
            firstName: 'Devendra',
            lastName: 'Kumar',
            gender: 'MALE' as const,
            dateOfBirth: '1985-01-10',
          },
          {
            type: PassengerType.INFANT,
            title: 'MSTR' as const,
            firstName: 'Reyansh',
            lastName: 'Kumar',
            gender: 'MALE' as const,
            dateOfBirth: '2025-06-01',
            associatedAdultIndex: 99, // Non-existent adult
          },
        ],
        ssrSelections: [],
      };

      const parseResult = ValidatePassengersSchema.safeParse(payload);
      expect(parseResult.success).toBe(false);
    });

    it('should reject when infant title violates airline rules (e.g. MR for infant)', () => {
      const invalidInfant = {
        type: PassengerType.INFANT,
        title: 'MR', // Violates MSTR / MISS rule for infants
        firstName: 'Baby',
        lastName: 'Sharma',
        gender: 'MALE',
        dateOfBirth: '2025-06-01',
      };

      const result = PassengerSchema.safeParse(invalidInfant);
      expect(result.success).toBe(false);
    });
  });

  describe('Draft Booking Creation', () => {
    it('should create booking draft in database with unique booking reference', async () => {
      const payload = {
        traceId: 'trace-draft-1',
        resultIndex: 'OB3[TBO]',
        contact: {
          email: 'lead@example.com',
          countryCode: '+91',
          phone: '9876543210',
        },
        passengers: [
          {
            type: PassengerType.ADULT,
            title: 'MR' as const,
            firstName: 'Aarav',
            lastName: 'Sharma',
            gender: 'MALE' as const,
            dateOfBirth: '1990-05-15',
            isLead: true,
          },
        ],
        ssrSelections: [],
        paymentMethod: 'ONLINE_GATEWAY' as const,
        flightDetails: {
          airlineCode: 'SG',
          airlineName: 'SpiceJet',
          flightNumber: 'SG-612',
          isLcc: true,
          origin: 'DEL',
          destination: 'BOM',
          departureDate: '2026-11-26',
          totalAmount: 3908.77,
          baseFare: 2908,
          taxes: 999,
          currency: 'INR',
        },
      };

      const bookingDraft = await service.createDraftBooking(payload);
      expect(bookingDraft).toBeDefined();
      expect(bookingDraft.bookingReference).toBe('BK-TEST-1234');
      expect(bookingDraft.status).toBe('DRAFT');
      expect(bookingDraft.origin).toBe('DEL');
      expect(bookingDraft.destination).toBe('BOM');
      expect(prismaService.$transaction).toHaveBeenCalled();
    });
  });

  describe('Split Round-Trip Bookings, Multi-Passenger & Reconciliation', () => {
    it('should create a split round-trip draft combining OB+IB server-side offers for 2 adults', async () => {
      let createdBookingArgs: any = null;
      const createdSegments: any[] = [];
      let createdPassengersCount = 0;

      prismaService.flightSearch = {
        findUnique: jest.fn().mockResolvedValue({
          id: 'fs-rt-1',
          traceId: 'trace-rt-1',
          tripType: 'ROUND_TRIP',
          adults: 2,
          children: 0,
          infants: 0,
          offers: [
            {
              id: 'offer-ob-1',
              resultIndex: 'OB1[TBO]',
              isLcc: true,
              validatingAirline: '6E',
              baseFare: 6000,
              taxes: 1600,
              markup: 200,
              totalSellingPrice: 7800,
              currency: 'INR',
            },
            {
              id: 'offer-ib-1',
              resultIndex: 'IB1[TBO]',
              isLcc: true,
              validatingAirline: 'AI',
              baseFare: 7000,
              taxes: 1800,
              markup: 200,
              totalSellingPrice: 9000,
              currency: 'INR',
            },
          ],
        }),
      };
      prismaService.fareQuote = { findFirst: jest.fn().mockResolvedValue(null) };

      prismaService.$transaction = jest.fn().mockImplementation(async (callback) => {
        return callback({
          booking: {
            create: jest.fn().mockImplementation(async (args) => {
              createdBookingArgs = args.data;
              return {
                id: 'book-rt-1',
                ...args.data,
                createdAt: new Date(),
              };
            }),
          },
          bookingSegment: {
            create: jest.fn().mockImplementation(async (args) => {
              createdSegments.push(args.data);
              return { id: `seg-${createdSegments.length}` };
            }),
          },
          passenger: {
            create: jest.fn().mockImplementation(async () => {
              createdPassengersCount++;
              return { id: `pax-${createdPassengersCount}` };
            }),
          },
          bookingPriceBreakdown: {
            create: jest.fn().mockResolvedValue({ id: 'bd-rt-1' }),
          },
          bookingStatusHistory: {
            create: jest.fn().mockResolvedValue({ id: 'hist-rt-1' }),
          },
        });
      });

      const payload = {
        traceId: 'trace-rt-1',
        resultIndex: 'OB1[TBO]',
        returnResultIndex: 'IB1[TBO]',
        contact: {
          email: 'lead@example.com',
          countryCode: '+91',
          phone: '9876543210',
        },
        passengers: [
          {
            type: PassengerType.ADULT,
            title: 'MR' as const,
            firstName: 'Aarav',
            lastName: 'Sharma',
            gender: 'MALE' as const,
            dateOfBirth: '1990-05-15',
            isLead: true,
          },
          {
            type: PassengerType.ADULT,
            title: 'MRS' as const,
            firstName: 'Pooja',
            lastName: 'Sharma',
            gender: 'FEMALE' as const,
            dateOfBirth: '1992-07-12',
            isLead: false,
          },
        ],
        ssrSelections: [],
        paymentMethod: 'ONLINE_GATEWAY' as const,
        flightDetails: {
          airlineCode: '6E',
          airlineName: 'IndiGo',
          flightNumber: '6E-201',
          isLcc: true,
          returnIsLcc: true,
          returnAirlineCode: 'AI',
          returnAirlineName: 'Air India',
          returnFlightNumber: 'AI-805',
          origin: 'DEL',
          destination: 'BOM',
          departureDate: '2026-12-18',
          returnDate: '2026-12-20',
          totalAmount: 16800,
          baseFare: 13000,
          taxes: 3400,
          currency: 'INR',
          segments: [
            {
              tripIndicator: 1,
              airlineCode: '6E',
              airlineName: 'IndiGo',
              flightNumber: '6E-201',
              originAirport: 'DEL',
              destinationAirport: 'BOM',
              departureTime: '2026-12-18T08:00:00',
              arrivalTime: '2026-12-18T10:15:00',
              durationMinutes: 135,
            },
            {
              tripIndicator: 2,
              airlineCode: 'AI',
              airlineName: 'Air India',
              flightNumber: 'AI-805',
              originAirport: 'BOM',
              destinationAirport: 'DEL',
              departureTime: '2026-12-20T18:00:00',
              arrivalTime: '2026-12-20T20:15:00',
              durationMinutes: 135,
            },
          ],
        },
      };

      const draft = await service.createDraftBooking(payload);
      expect(draft).toBeDefined();
      expect(createdBookingArgs.tboResultIndex).toBe('OB1[TBO]');
      expect(createdBookingArgs.tboReturnResultIndex).toBe('IB1[TBO]');
      expect(createdBookingArgs.flightOfferId).toBe('offer-ob-1');
      expect(createdBookingArgs.returnFlightOfferId).toBe('offer-ib-1');
      expect(createdBookingArgs.totalProviderFare).toBe(13000);
      expect(createdBookingArgs.totalTax).toBe(3400);
      expect(createdPassengersCount).toBe(2);
      expect(createdSegments).toHaveLength(2);
      expect(createdSegments.map((s) => s.tripIndicator)).toEqual([1, 2]);
    });

    it('should reconcile a split round-trip booking with confirmed OB and IB PNRs into TICKETED', async () => {
      const mockBookingRecord: any = {
        id: 'book-rec-rt-1',
        bookingReference: 'BK-REC-RT1',
        status: 'PENDING_VERIFICATION',
        origin: 'DEL',
        destination: 'BOM',
        departureDate: new Date('2026-12-18T00:00:00Z'),
        returnDate: new Date('2026-12-20T00:00:00Z'),
        createdAt: new Date('2026-12-09T11:55:00Z'),
        statusHistory: [],
        tboTraceId: 'trace-rec-rt-1',
        tboResultIndex: 'OB1[TBO]',
        tboReturnResultIndex: 'IB1[TBO]',
        tboPnr: 'OBPNR1',
        tboBookingId: '1001',
        tboReturnPnr: 'IBPNR2',
        tboReturnBookingId: '1002',
        totalSellingPrice: 16800,
        totalProviderFare: 13000,
        totalTax: 3400,
        totalMarkup: 400,
        currency: 'INR',
        customer: { id: 'cust-1', userId: 'user-1', firstName: 'Aarav', lastName: 'Sharma' },
        businessAccount: null,
        passengers: [
          {
            id: 'pax-1',
            type: PassengerType.ADULT,
            title: 'MR',
            firstName: 'Aarav',
            lastName: 'Sharma',
            gender: 'MALE',
            dateOfBirth: new Date('1990-05-15T00:00:00Z'),
          },
          {
            id: 'pax-2',
            type: PassengerType.ADULT,
            title: 'MRS',
            firstName: 'Pooja',
            lastName: 'Sharma',
            gender: 'FEMALE',
            dateOfBirth: new Date('1992-07-12T00:00:00Z'),
          },
        ],
        segments: [
          {
            tripIndicator: 1,
            airlineCode: '6E',
            airlineName: 'IndiGo',
            flightNumber: '201',
            originAirport: 'DEL',
            destinationAirport: 'BOM',
            departureTime: new Date('2026-12-18T08:00:00Z'),
            arrivalTime: new Date('2026-12-18T10:15:00Z'),
            durationMinutes: 135,
          },
          {
            tripIndicator: 2,
            airlineCode: 'AI',
            airlineName: 'Air India',
            flightNumber: '805',
            originAirport: 'BOM',
            destinationAirport: 'DEL',
            departureTime: new Date('2026-12-20T18:00:00Z'),
            arrivalTime: new Date('2026-12-20T20:15:00Z'),
            durationMinutes: 135,
          },
        ],
        priceBreakdown: null,
        payments: [],
        walletReservation: null,
        tickets: [
          {
            id: 'tkt-ob-1',
            passengerId: 'pax-1',
            tripIndicator: 1,
            ticketNumber: 'TKT-OB-1',
            status: 'ISSUED',
            issueDate: new Date('2026-12-09T12:00:00Z'),
          },
          {
            id: 'tkt-ob-2',
            passengerId: 'pax-2',
            tripIndicator: 1,
            ticketNumber: 'TKT-OB-2',
            status: 'ISSUED',
            issueDate: new Date('2026-12-09T12:00:00Z'),
          },
        ],
      };

      const createdTickets: any[] = [];
      let bookingUpdatedData: any = null;

      prismaService.booking = {
        findFirst: jest.fn().mockResolvedValue(mockBookingRecord),
        findUnique: jest.fn().mockResolvedValue({
          ...mockBookingRecord,
          status: 'TICKETED',
          tboPnr: 'OBPNR1',
          tboReturnPnr: 'IBPNR2',
          tickets: [
            ...mockBookingRecord.tickets,
            {
              id: 'tkt-ib-1',
              passengerId: 'pax-1',
              tripIndicator: 2,
              ticketNumber: 'TKT-IB-1',
              status: 'ISSUED',
              issueDate: new Date('2026-12-09T12:05:00Z'),
            },
            {
              id: 'tkt-ib-2',
              passengerId: 'pax-2',
              tripIndicator: 2,
              ticketNumber: 'TKT-IB-2',
              status: 'ISSUED',
              issueDate: new Date('2026-12-09T12:05:00Z'),
            },
          ],
        }),
      };

      prismaService.$transaction = jest.fn().mockImplementation(async (cb) => {
        return cb({
          booking: {
            update: jest.fn().mockImplementation(async (args) => {
              bookingUpdatedData = args.data;
              return args.data;
            }),
          },
          ticket: {
            create: jest.fn().mockImplementation(async (args) => {
              createdTickets.push(args.data);
              return args.data;
            }),
          },
          bookingStatusHistory: { create: jest.fn().mockResolvedValue({}) },
          payment: { updateMany: jest.fn().mockResolvedValue({}) },
        });
      });

      tboClient.getBookingDetails = jest.fn().mockResolvedValueOnce({
        Response: {
          ResponseStatus: 1,
          FlightItinerary: {
            PNR: 'IBPNR2',
            BookingId: 1002,
            TicketStatus: 1,
            Passenger: [
              { FirstName: 'Aarav', LastName: 'Sharma', Ticket: { TicketNumber: 'TKT-IB-1', TicketId: 901 } },
              { FirstName: 'Pooja', LastName: 'Sharma', Ticket: { TicketNumber: 'TKT-IB-2', TicketId: 902 } },
            ],
          },
        },
      });

      const res: any = await service.reconcileBooking('BK-REC-RT1', 'admin-1');
      expect(res.reconciliationOutcome).toBe('CONFIRMED_TICKETED');
      expect(tboClient.getBookingDetails).toHaveBeenCalledWith({
        traceId: 'trace-rec-rt-1',
        pnr: 'IBPNR2',
        bookingId: '1002',
      });
      expect(bookingUpdatedData.status).toBe('TICKETED');
      expect(bookingUpdatedData.tboReturnPnr).toBe('IBPNR2');
      expect(createdTickets.some((t) => t.tripIndicator === 2 && t.ticketNumber === 'TKT-IB-1')).toBe(true);
    });
  });
});
