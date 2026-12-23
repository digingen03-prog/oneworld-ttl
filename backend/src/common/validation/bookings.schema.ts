import { z } from 'zod';
import { PassengerType, SSRType } from '../types';

export const PassengerSchema = z
  .object({
    type: z.nativeEnum(PassengerType),
    title: z.enum(['MR', 'MS', 'MRS', 'MSTR', 'MISS'], {
      errorMap: () => ({ message: 'Please select a valid title (MR, MS, MRS, MSTR, MISS)' }),
    }),
    firstName: z
      .string()
      .min(2, 'First name must be at least 2 characters')
      .max(50, 'First name must not exceed 50 characters')
      .trim()
      .regex(/^[a-zA-Z\s]+$/, 'First name should only contain alphabetic characters'),
    lastName: z
      .string()
      .min(2, 'Last name must be at least 2 characters')
      .max(50, 'Last name must not exceed 50 characters')
      .trim()
      .regex(/^[a-zA-Z\s]+$/, 'Last name should only contain alphabetic characters'),
    gender: z.enum(['MALE', 'FEMALE', 'OTHER']),
    dateOfBirth: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date of birth must be in YYYY-MM-DD format'),
    associatedAdultIndex: z.number().int().min(0).optional(),
    isLead: z.boolean().default(false),
    passportNumber: z.string().min(5).max(20).optional().or(z.literal('')),
    passportExpiry: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal('')),
    passportIssueCountry: z.string().min(2).max(3).toUpperCase().optional().or(z.literal('')),
  })
  .refine(
    (pax) => {
      // Validate age ranges based on type
      const birth = new Date(pax.dateOfBirth);
      if (isNaN(birth.getTime())) return false;
      const now = new Date();
      const ageInMs = now.getTime() - birth.getTime();
      const ageInYears = ageInMs / (1000 * 60 * 60 * 24 * 365.25);

      if (pax.type === PassengerType.INFANT) {
        return ageInYears < 2.0 && ageInYears >= 0;
      } else if (pax.type === PassengerType.CHILD) {
        return ageInYears >= 2.0 && ageInYears < 12.0;
      } else if (pax.type === PassengerType.ADULT) {
        return ageInYears >= 12.0;
      }
      return true;
    },
    {
      message: 'Date of birth does not match passenger type (Adult: 12+ yrs, Child: 2-11 yrs, Infant: 0-1 yr)',
      path: ['dateOfBirth'],
    },
  )
  .refine(
    (pax) => {
      // Infant must have valid title MSTR or MISS
      if (pax.type === PassengerType.INFANT) {
        return pax.title === 'MSTR' || pax.title === 'MISS';
      }
      return true;
    },
    {
      message: 'Infant title must be MSTR for male or MISS for female according to airline regulations',
      path: ['title'],
    },
  );

export const BookingContactSchema = z.object({
  email: z
    .string()
    .min(5, 'Email is required')
    .email('Please enter a valid email address')
    .trim(),
  countryCode: z
    .string()
    .min(1, 'Country code required')
    .max(6)
    .regex(/^\+?\d+$/, 'Invalid country code format')
    .default('+91'),
  phone: z
    .string()
    .min(8, 'Phone number must be at least 8 digits')
    .max(15, 'Phone number must not exceed 15 digits')
    .regex(/^\d+$/, 'Phone number must only contain digits')
    .trim(),
});

export const SSRSelectionSchema = z.object({
  passengerIndex: z.number().int().min(0),
  segmentIndex: z.number().int().min(0),
  type: z.nativeEnum(SSRType),
  code: z.string().min(1),
  description: z.string().min(1),
  price: z.number().nonnegative(),
});

export const ValidatePassengersSchema = z
  .object({
    traceId: z.string().min(1, 'Trace ID is required'),
    resultIndex: z.string().min(1, 'Result index is required'),
    returnResultIndex: z.preprocess(
      (v) => (v === '' || v === null ? undefined : v),
      z.string().min(1).optional(),
    ),
    contact: BookingContactSchema,
    passengers: z.array(PassengerSchema).min(1, 'At least one passenger is required'),
    ssrSelections: z.array(SSRSelectionSchema).default([]),
  })
  .refine(
    (data) => {
      const adultCount = data.passengers.filter((p) => p.type === PassengerType.ADULT).length;
      const infantCount = data.passengers.filter((p) => p.type === PassengerType.INFANT).length;

      // Rule: At least 1 adult
      if (adultCount < 1) return false;
      // Rule: Infants cannot exceed adults
      if (infantCount > adultCount) return false;

      // Rule: Every infant must reference a valid adult
      const infants = data.passengers.filter((p) => p.type === PassengerType.INFANT);
      for (const infant of infants) {
        if (
          infant.associatedAdultIndex === undefined ||
          infant.associatedAdultIndex < 0 ||
          infant.associatedAdultIndex >= data.passengers.length ||
          data.passengers[infant.associatedAdultIndex]?.type !== PassengerType.ADULT
        ) {
          return false;
        }
      }
      return true;
    },
    {
      message: 'Invalid passenger distribution: At least one adult is required, infants cannot exceed adults, and each infant must be assigned to an adult.',
      path: ['passengers'],
    },
  );

export const CreateBookingDraftSchema = z
  .object({
    traceId: z.string().min(1, 'Trace ID is required'),
    resultIndex: z.string().min(1, 'Result index is required'),
    returnResultIndex: z.preprocess(
      (v) => (v === '' || v === null ? undefined : v),
      z.string().min(1).optional(),
    ),
    contact: BookingContactSchema,
    passengers: z.array(PassengerSchema).min(1, 'At least one passenger is required'),
    ssrSelections: z.array(SSRSelectionSchema).default([]),
    paymentMethod: z.enum(['BUSINESS_WALLET', 'ONLINE_GATEWAY']).default('ONLINE_GATEWAY'),
    flightDetails: z
      .object({
        airlineCode: z.string().min(2),
        airlineName: z.string().min(2),
        flightNumber: z.string().min(1),
        isLcc: z.boolean().default(true),
        returnIsLcc: z.boolean().optional(),
        returnAirlineCode: z.string().min(2).optional(),
        returnAirlineName: z.string().min(1).optional(),
        returnFlightNumber: z.string().min(1).optional(),
        origin: z.string().length(3),
        destination: z.string().length(3),
        departureDate: z.string(),
        returnDate: z.string().optional().nullable(),
        totalAmount: z.number().positive(),
        baseFare: z.number().nonnegative(),
        taxes: z.number().nonnegative(),
        currency: z.string().default('INR'),
        segments: z
          .array(
            z.object({
              tripIndicator: z.number().int().min(1).max(2).optional(),
              airlineCode: z.string().min(2),
              airlineName: z.string().min(1),
              flightNumber: z.string().min(1),
              craft: z.string().optional().nullable(),
              originAirport: z.string().length(3),
              originTerminal: z.string().optional().nullable(),
              destinationAirport: z.string().length(3),
              destinationTerminal: z.string().optional().nullable(),
              departureTime: z.string().optional().nullable(),
              arrivalTime: z.string().optional().nullable(),
              durationMinutes: z.number().int().positive().optional(),
              baggageAllowance: z.string().optional().nullable(),
              cabinBaggage: z.string().optional().nullable(),
            }),
          )
          .optional(),
      })
      .optional(),
  })
  .refine(
    (data) => {
      const adultCount = data.passengers.filter((p) => p.type === PassengerType.ADULT).length;
      const infantCount = data.passengers.filter((p) => p.type === PassengerType.INFANT).length;
      return adultCount >= 1 && infantCount <= adultCount;
    },
    {
      message: 'Invalid passenger configuration: Must contain at least 1 adult and infants cannot exceed adults.',
      path: ['passengers'],
    },
  );

export const SSRRequestSchema = z.object({
  traceId: z.string().min(1, 'Trace ID is required'),
  resultIndex: z.string().min(1, 'Result index is required'),
});

export const ConfirmBookingSchema = z.object({
  bookingReference: z.string().min(3, 'Booking reference is required'),
  paymentMethod: z.enum(['ONLINE_GATEWAY', 'BUSINESS_WALLET']).default('ONLINE_GATEWAY'),
  paymentDetails: z
    .object({
      gatewayOrderId: z.string().optional(),
      gatewayPaymentId: z.string().optional(),
      gatewaySignature: z.string().optional(),
      cardNumberMasked: z.string().optional(),
    })
    .optional(),
  agreeTerms: z.boolean().refine((val) => val === true, {
    message: 'You must agree to the airline fare rules and cancellation terms',
  }),
});

export type PassengerInput = z.infer<typeof PassengerSchema>;
export type BookingContactInput = z.infer<typeof BookingContactSchema>;
export type SSRSelectionInput = z.infer<typeof SSRSelectionSchema>;
export type ValidatePassengersInput = z.infer<typeof ValidatePassengersSchema>;
export type CreateBookingDraftInput = z.infer<typeof CreateBookingDraftSchema>;
export type SSRRequestInput = z.infer<typeof SSRRequestSchema>;
export type ConfirmBookingInput = z.infer<typeof ConfirmBookingSchema>;
