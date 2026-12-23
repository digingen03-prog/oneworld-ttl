import { z } from 'zod';
import { CabinClass, TripType } from '../types';

export const FlightSearchSchema = z
  .object({
    tripType: z.preprocess(
      (v) => (typeof v === 'string' ? v.toUpperCase() : v),
      z.nativeEnum(TripType),
    ),
    origin: z.preprocess(
      (v) => (typeof v === 'string' ? v.trim().toUpperCase() : v),
      z.string().length(3, 'Origin must be a 3-letter IATA airport code'),
    ),
    destination: z.preprocess(
      (v) => (typeof v === 'string' ? v.trim().toUpperCase() : v),
      z.string().length(3, 'Destination must be a 3-letter IATA airport code'),
    ),
    departureDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'Departure date must be in YYYY-MM-DD format'),
    returnDate: z.preprocess(
      (v) => (v === '' || v === null || v === 'null' ? undefined : v),
      z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/, 'Return date must be in YYYY-MM-DD format')
        .optional(),
    ),
    adults: z.preprocess(
      (v) => (typeof v === 'string' ? parseInt(v, 10) : (v ?? 1)),
      z
        .number()
        .int()
        .min(1, 'At least 1 adult passenger is required')
        .max(9, 'Maximum 9 passengers permitted'),
    ),
    children: z.preprocess(
      (v) => (typeof v === 'string' ? parseInt(v, 10) : (v ?? 0)),
      z.number().int().min(0).max(8).default(0),
    ),
    infants: z.preprocess(
      (v) => (typeof v === 'string' ? parseInt(v, 10) : (v ?? 0)),
      z.number().int().min(0).max(4).default(0),
    ),
    cabinClass: z.preprocess(
      (v) => (typeof v === 'string' ? v.toUpperCase() : (v ?? CabinClass.ECONOMY)),
      z.nativeEnum(CabinClass).default(CabinClass.ECONOMY),
    ),
  })
  .refine(
    (data) => {
      if (data.tripType === TripType.ROUND_TRIP) {
        return !!data.returnDate && data.returnDate >= data.departureDate;
      }
      return true;
    },
    {
      message: 'Return date is required and must be on or after departure date for round-trip flights',
      path: ['returnDate'],
    },
  )
  .refine(
    (data) => data.origin !== data.destination,
    {
      message: 'Origin and destination airport cannot be the same',
      path: ['destination'],
    },
  )
  .refine(
    (data) => data.adults + data.children <= 9,
    {
      message: 'Total combined adult and child passengers cannot exceed 9',
      path: ['adults'],
    },
  )
  .refine(
    (data) => data.infants <= data.adults,
    {
      message: 'Number of infants cannot exceed number of adult passengers',
      path: ['infants'],
    },
  );

export const FareQuoteSchema = z.object({
  traceId: z.string().min(1, 'Trace ID is required'),
  resultIndex: z.string().min(1, 'Result index is required'),
  returnResultIndex: z.preprocess(
    (v) => (v === '' || v === null ? undefined : v),
    z.string().min(1).optional(),
  ),
});

export const FareRuleSchema = z.object({
  traceId: z.string().min(1, 'Trace ID is required'),
  resultIndex: z.string().min(1, 'Result index is required'),
});

export type FlightSearchInput = z.infer<typeof FlightSearchSchema>;
export type FareQuoteInput = z.infer<typeof FareQuoteSchema>;
export type FareRuleInput = z.infer<typeof FareRuleSchema>;
