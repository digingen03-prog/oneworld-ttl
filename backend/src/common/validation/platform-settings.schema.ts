import { z } from 'zod';

export const UpdatePlatformSettingsSchema = z.object({
  pricing: z
    .object({
      defaultCustomerMarkupPercent: z.number().min(0).max(50).optional(),
      defaultAgencyMarkupPercent: z.number().min(0).max(50).optional(),
      defaultCorporateMarkupPercent: z.number().min(0).max(50).optional(),
      defaultCurrency: z.string().trim().length(3).optional(),
      bookingDraftExpiryMinutes: z.number().int().min(5).max(180).optional(),
    })
    .optional(),
  company: z
    .object({
      brandName: z.string().trim().min(2).max(120).optional(),
      legalName: z.string().trim().max(160).optional(),
      supportEmail: z.string().trim().email().or(z.literal('')).optional(),
      supportPhone: z.string().trim().max(40).optional(),
      website: z.string().trim().max(200).optional(),
      address: z.string().trim().max(300).optional(),
      city: z.string().trim().max(80).optional(),
      state: z.string().trim().max(80).optional(),
      country: z.string().trim().max(80).optional(),
      postalCode: z.string().trim().max(20).optional(),
      gstNumber: z.string().trim().max(30).optional(),
      panNumber: z.string().trim().max(20).optional(),
      smeRegistrationNumber: z.string().trim().max(60).optional(),
      iataCode: z.string().trim().max(30).optional(),
      invoicePrefix: z.string().trim().max(20).optional(),
      invoiceFooterNotes: z.string().trim().max(600).optional(),
    })
    .optional(),
});

export type UpdatePlatformSettingsInput = z.infer<typeof UpdatePlatformSettingsSchema>;
