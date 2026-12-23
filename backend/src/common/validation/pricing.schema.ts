import { z } from 'zod';

export const PricingRuleSchema = z.object({
  name: z.string().min(2, 'Rule name is required').trim(),
  businessAccountId: z.string().uuid().optional().nullable(),
  markupType: z.enum(['PERCENTAGE', 'FIXED']).default('PERCENTAGE'),
  markupValue: z.number().min(0, 'Markup value must be 0 or positive'),
  appliesToRole: z.string().default('ALL'),
  airlineCode: z.string().length(2).or(z.string().length(3)).optional().nullable(),
  origin: z.string().length(3).optional().nullable(),
  destination: z.string().length(3).optional().nullable(),
  priority: z.number().int().default(0),
  minMarkup: z.number().min(0).optional().nullable(),
  maxMarkup: z.number().min(0).optional().nullable(),
  effectiveFrom: z.string().datetime().optional().nullable(),
  effectiveTo: z.string().datetime().optional().nullable(),
  isActive: z.boolean().default(true),
});

export type PricingRuleInput = z.infer<typeof PricingRuleSchema>;
