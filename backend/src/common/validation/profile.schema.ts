import { z } from 'zod';

const optionalTrimmed = (max = 255) =>
  z.preprocess(
    (v) => (v === '' ? null : typeof v === 'string' ? v.trim() : v),
    z.string().max(max).nullable().optional(),
  );

export const UpdatePersonalProfileSchema = z.object({
  firstName: z.string().min(2, 'First name must be at least 2 characters').max(100).trim(),
  lastName: z.string().min(2, 'Last name must be at least 2 characters').max(100).trim(),
  phone: z
    .string()
    .min(6, 'Phone number must be at least 6 characters')
    .max(30, 'Phone number is too long')
    .regex(/^\+?[0-9\s\-()]+$/, 'Invalid phone number format')
    .trim(),
  addressLine1: optionalTrimmed(255),
  city: optionalTrimmed(100),
  state: optionalTrimmed(100),
  country: optionalTrimmed(100),
  postalCode: optionalTrimmed(20),
});

export const StrongPasswordField = z
  .string()
  .min(10, 'Password must be at least 10 characters long')
  .regex(/[A-Z]/, 'Password must contain at least one uppercase letter')
  .regex(/[a-z]/, 'Password must contain at least one lowercase letter')
  .regex(/[0-9]/, 'Password must contain at least one number')
  .regex(/[^A-Za-z0-9]/, 'Password must contain at least one special character');

export const ChangePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Current password is required'),
    newPassword: StrongPasswordField,
    confirmPassword: z.string().min(1, 'Please confirm your new password'),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: 'New password and confirmation do not match',
    path: ['confirmPassword'],
  })
  .refine((data) => data.newPassword !== data.currentPassword, {
    message: 'New password must be different from your current password',
    path: ['newPassword'],
  });

export const UpdateCompanyProfileSchema = z.object({
  name: z.string().min(2, 'Company / agency name must be at least 2 characters').max(200).trim(),
  legalName: optionalTrimmed(200),
  registeredAddress: optionalTrimmed(255),
  officeAddress: optionalTrimmed(255),
  address: optionalTrimmed(255),
  country: z.string().min(2, 'Country is required').max(100).trim(),
  state: optionalTrimmed(100),
  city: optionalTrimmed(100),
  postalCode: optionalTrimmed(20),
  contactEmail: z
    .string()
    .email('Please provide a valid business email address')
    .max(100)
    .toLowerCase()
    .trim(),
  contactPhone: z
    .string()
    .min(6, 'Business phone number must be at least 6 characters')
    .max(30)
    .regex(/^\+?[0-9\s\-()]+$/, 'Invalid business phone format')
    .trim(),
  website: z.preprocess(
    (v) => (v === '' ? null : typeof v === 'string' ? v.trim() : v),
    z
      .string()
      .max(255)
      .refine(
        (val) => /^https?:\/\/.+/i.test(val),
        'Website must start with http:// or https://',
      )
      .nullable()
      .optional(),
  ),
  registrationNumber: optionalTrimmed(100),
  gstNumber: optionalTrimmed(30),
  taxId: optionalTrimmed(50),
  contactPerson: optionalTrimmed(100),
  contactDesignation: optionalTrimmed(100),
});

export type UpdatePersonalProfileInput = z.infer<typeof UpdatePersonalProfileSchema>;
export type ChangePasswordInput = z.infer<typeof ChangePasswordSchema>;
export type UpdateCompanyProfileInput = z.infer<typeof UpdateCompanyProfileSchema>;
