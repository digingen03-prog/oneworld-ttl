import { z } from 'zod';

export const CreateIndividualCustomerSchema = z.object({
  email: z.string().email('Please enter a valid email address').toLowerCase().trim(),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters long'),
  firstName: z.string().min(2, 'First name is required').trim(),
  lastName: z.string().min(2, 'Last name is required').trim(),
  phone: z.string().min(8, 'Valid phone number is required').trim(),
  addressLine1: z.string().optional(),
  city: z.string().optional(),
  state: z.string().optional(),
  country: z.string().default('India'),
  postalCode: z.string().optional(),
});

export const CreateTravelAgencySchema = z.object({
  name: z.string().min(2, 'Agency name is required').trim(),
  legalName: z.string().min(2, 'Legal company name is required').trim(),
  contactPerson: z.string().min(2, 'Contact person is required').trim(),
  contactEmail: z.string().email('Valid contact email is required').toLowerCase().trim(),
  contactPhone: z.string().min(8, 'Valid phone number is required').trim(),
  address: z.string().optional(),
  city: z.string().optional(),
  state: z.string().optional(),
  country: z.string().default('India'),
  postalCode: z.string().optional(),
  gstNumber: z.string().optional(),
  panNumber: z.string().optional(),
  defaultCurrency: z.string().length(3).default('INR'),
  initialAllocation: z.number().min(0).optional().default(0),
  markupPercentage: z.number().min(0).max(100).default(3.5),
  notes: z.string().optional(),
});

export const CreateCorporateCompanySchema = z.object({
  name: z.string().min(2, 'Corporate name is required').trim(),
  legalName: z.string().min(2, 'Legal company name is required').trim(),
  contactPerson: z.string().min(2, 'Contact person is required').trim(),
  contactEmail: z.string().email('Valid contact email is required').toLowerCase().trim(),
  contactPhone: z.string().min(8, 'Valid phone number is required').trim(),
  address: z.string().optional(),
  city: z.string().optional(),
  state: z.string().optional(),
  country: z.string().default('India'),
  postalCode: z.string().optional(),
  gstNumber: z.string().optional(),
  panNumber: z.string().optional(),
  defaultCurrency: z.string().length(3).default('INR'),
  initialAllocation: z.number().min(0).optional().default(0),
  markupPercentage: z.number().min(0).max(100).default(3.5),
  notes: z.string().optional(),
});

export const UpdateBusinessAccountSchema = z.object({
  name: z.string().min(2).optional(),
  legalName: z.string().optional().nullable(),
  contactPerson: z.string().optional().nullable(),
  contactEmail: z.string().email().optional(),
  contactPhone: z.string().optional(),
  address: z.string().optional().nullable(),
  city: z.string().optional().nullable(),
  state: z.string().optional().nullable(),
  country: z.string().optional(),
  postalCode: z.string().optional().nullable(),
  gstNumber: z.string().optional().nullable(),
  panNumber: z.string().optional().nullable(),
  markupPercentage: z.number().min(0).max(100).optional(),
  status: z.enum(['ACTIVE', 'SUSPENDED', 'CLOSED']).optional(),
  notes: z.string().optional().nullable(),
});

export type CreateIndividualCustomerInput = z.infer<typeof CreateIndividualCustomerSchema>;
export type CreateTravelAgencyInput = z.infer<typeof CreateTravelAgencySchema>;
export type CreateCorporateCompanyInput = z.infer<typeof CreateCorporateCompanySchema>;
export type UpdateBusinessAccountInput = z.infer<typeof UpdateBusinessAccountSchema>;
