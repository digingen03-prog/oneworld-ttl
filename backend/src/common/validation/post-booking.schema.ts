import { z } from 'zod';

export const CancellationQuoteSchema = z.object({
  passengerIds: z.array(z.string().uuid()).optional(),
  cancellationType: z.enum(['VOLUNTARY', 'AIRLINE_CANCELLED', 'NO_SHOW']).default('VOLUNTARY'),
  reason: z.string().trim().max(255).optional(),
});

export type CancellationQuoteInput = z.infer<typeof CancellationQuoteSchema>;

export const ConfirmCancellationSchema = z.object({
  passengerIds: z.array(z.string().uuid()).optional(),
  cancellationType: z.enum(['VOLUNTARY', 'AIRLINE_CANCELLED', 'NO_SHOW']).default('VOLUNTARY'),
  reason: z.string().trim().max(255).optional(),
  idempotencyKey: z.string().trim().min(6).max(120).optional(),
  acknowledgeCharges: z.boolean().refine((v) => v === true, {
    message: 'You must review and acknowledge the cancellation terms before confirming.',
  }),
});

export type ConfirmCancellationInput = z.infer<typeof ConfirmCancellationSchema>;

export const FlightChangeSearchSchema = z.object({
  departureDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'departureDate must be YYYY-MM-DD'),
  origin: z.string().trim().length(3).optional(),
  destination: z.string().trim().length(3).optional(),
  cabinClass: z.enum(['ECONOMY', 'PREMIUM_ECONOMY', 'BUSINESS', 'FIRST']).optional(),
});

export type FlightChangeSearchInput = z.infer<typeof FlightChangeSearchSchema>;

export const FlightChangeQuoteSchema = z.object({
  traceId: z.string().trim().min(2).max(100),
  resultIndex: z.string().trim().min(1).max(255),
  changeScope: z.enum(['DATE_TIME', 'ROUTE', 'PASSENGER_SUBSET']).default('DATE_TIME'),
  passengerIds: z.array(z.string().uuid()).optional(),
  reason: z.string().trim().max(255).optional(),
});

export type FlightChangeQuoteInput = z.infer<typeof FlightChangeQuoteSchema>;

export const ConfirmFlightChangeSchema = z.object({
  paymentMethod: z.enum(['BUSINESS_WALLET', 'ONLINE_GATEWAY']).optional(),
  gatewayOrderId: z.string().trim().max(100).optional(),
  gatewayPaymentId: z.string().trim().max(100).optional(),
  gatewaySignature: z.string().trim().max(256).optional(),
  idempotencyKey: z.string().trim().min(6).max(120).optional(),
  acknowledgeFareDifference: z.boolean().refine((v) => v === true, {
    message: 'You must acknowledge the fare difference and airline change terms before confirming.',
  }),
});

export type ConfirmFlightChangeInput = z.infer<typeof ConfirmFlightChangeSchema>;

export const ScheduleChangeDecisionSchema = z.object({
  decision: z.enum([
    'ACCEPT_REVISED',
    'REQUEST_ALTERNATIVE',
    'REQUEST_CANCELLATION_REFUND',
    'CONTACT_SUPPORT',
  ]),
  notes: z.string().trim().max(500).optional(),
});

export type ScheduleChangeDecisionInput = z.infer<typeof ScheduleChangeDecisionSchema>;

export const AdminUpdateScheduleChangeSchema = z.object({
  adminStatus: z.enum(['OPEN', 'IN_PROGRESS', 'AWAITING_PROVIDER', 'RESOLVED', 'ESCALATED']),
  verifiedProviderOutcome: z.boolean().optional(),
  involuntaryWaiverEligible: z.boolean().optional(),
  adminNotes: z.string().trim().max(1000).optional(),
});

export type AdminUpdateScheduleChangeInput = z.infer<typeof AdminUpdateScheduleChangeSchema>;

export const AdminCompleteFlightChangeSchema = z.object({
  newTboPnr: z.string().trim().min(2).max(50).optional(),
  newTboBookingId: z.string().trim().min(1).max(50).optional(),
  verifiedProviderOutcome: z.boolean(),
  updatedSegments: z
    .array(
      z.object({
        airlineCode: z.string().trim().min(2).max(10),
        airlineName: z.string().trim().min(1).max(100),
        flightNumber: z.string().trim().min(1).max(20),
        originAirport: z.string().trim().length(3),
        originTerminal: z.string().trim().max(10).nullable().optional(),
        destinationAirport: z.string().trim().length(3),
        destinationTerminal: z.string().trim().max(10).nullable().optional(),
        departureTime: z.string(),
        arrivalTime: z.string(),
        durationMinutes: z.number().int().positive(),
        cabinClass: z.string().trim().max(30).optional(),
      }),
    )
    .optional(),
  newTicketNumbers: z.array(z.string().trim().min(3).max(50)).optional(),
  adminNotes: z.string().trim().max(1000).optional(),
});

export type AdminCompleteFlightChangeInput = z.infer<typeof AdminCompleteFlightChangeSchema>;

export const AdminRefundActionSchema = z.object({
  action: z.enum(['RECONCILE', 'RETRY']),
  notes: z.string().trim().max(500).optional(),
});

export type AdminRefundActionInput = z.infer<typeof AdminRefundActionSchema>;
