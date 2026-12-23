import { z } from 'zod';

export const CreateProviderTopupSchema = z.object({
  amount: z.number().positive('Top-up amount must be strictly greater than 0'),
  currency: z.string().length(3).toUpperCase().default('INR'),
  providerReference: z.string().min(2, 'Provider transaction reference is required').trim(),
  bankReference: z.string().min(2, 'Bank deposit reference is required').trim(),
  proofFileUrl: z.string().url('Proof must be a valid URL').optional(),
  notes: z.string().max(500).optional(),
});

export const AllocateWalletFundsSchema = z.object({
  businessAccountId: z.string().uuid('Invalid business account ID format'),
  amount: z.number().positive('Allocation amount must be strictly greater than 0'),
  currency: z.string().length(3).toUpperCase().default('INR'),
  reference: z.string().min(3, 'Transaction reference is required').trim(),
  notes: z.string().max(500).optional(),
});

export type CreateProviderTopupInput = z.infer<typeof CreateProviderTopupSchema>;
export type AllocateWalletFundsInput = z.infer<typeof AllocateWalletFundsSchema>;
