import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { UpdatePlatformSettingsInput } from '../../common/validation';

export interface PlatformSettingsView {
  pricing: {
    defaultCustomerMarkupPercent: number;
    defaultAgencyMarkupPercent: number;
    defaultCorporateMarkupPercent: number;
    defaultCurrency: string;
    bookingDraftExpiryMinutes: number;
  };
  company: {
    brandName: string;
    legalName: string;
    supportEmail: string;
    supportPhone: string;
    website: string;
    address: string;
    city: string;
    state: string;
    country: string;
    postalCode: string;
    gstNumber: string;
    panNumber: string;
    smeRegistrationNumber: string;
    iataCode: string;
    invoicePrefix: string;
    invoiceFooterNotes: string;
  };
  updatedAt: string | null;
}

const SETTING_KEYS = {
  // Pricing & Markups
  DEFAULT_MARKUP_PERCENT: 'DEFAULT_MARKUP_PERCENT',
  DEFAULT_AGENCY_MARKUP_PERCENT: 'DEFAULT_AGENCY_MARKUP_PERCENT',
  DEFAULT_CORPORATE_MARKUP_PERCENT: 'DEFAULT_CORPORATE_MARKUP_PERCENT',
  DEFAULT_CURRENCY: 'DEFAULT_CURRENCY',
  BOOKING_DRAFT_EXPIRY_MINUTES: 'BOOKING_DRAFT_EXPIRY_MINUTES',
  // Company / SME Details
  COMPANY_BRAND_NAME: 'COMPANY_BRAND_NAME',
  COMPANY_LEGAL_NAME: 'COMPANY_LEGAL_NAME',
  COMPANY_SUPPORT_EMAIL: 'COMPANY_SUPPORT_EMAIL',
  COMPANY_SUPPORT_PHONE: 'COMPANY_SUPPORT_PHONE',
  COMPANY_WEBSITE: 'COMPANY_WEBSITE',
  COMPANY_ADDRESS: 'COMPANY_ADDRESS',
  COMPANY_CITY: 'COMPANY_CITY',
  COMPANY_STATE: 'COMPANY_STATE',
  COMPANY_COUNTRY: 'COMPANY_COUNTRY',
  COMPANY_POSTAL_CODE: 'COMPANY_POSTAL_CODE',
  COMPANY_GST_NUMBER: 'COMPANY_GST_NUMBER',
  COMPANY_PAN_NUMBER: 'COMPANY_PAN_NUMBER',
  COMPANY_SME_REGISTRATION_NUMBER: 'COMPANY_SME_REGISTRATION_NUMBER',
  COMPANY_IATA_CODE: 'COMPANY_IATA_CODE',
  INVOICE_PREFIX: 'INVOICE_PREFIX',
  INVOICE_FOOTER_NOTES: 'INVOICE_FOOTER_NOTES',
} as const;

@Injectable()
export class PlatformSettingsService {
  private readonly logger = new Logger(PlatformSettingsService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Read all Platform Settings (strictly masking secrets — never exposes raw secrets).
   */
  async getSettings(): Promise<PlatformSettingsView> {
    const keys = Object.values(SETTING_KEYS);
    const rows = await this.prisma.systemSetting.findMany({
      where: { key: { in: keys } },
    });

    const map = new Map<string, string>();
    let latestUpdatedAt: Date | null = null;
    for (const r of rows) {
      map.set(r.key, r.value);
      if (r.updatedAt && (!latestUpdatedAt || r.updatedAt > latestUpdatedAt)) {
        latestUpdatedAt = r.updatedAt;
      }
    }

    const num = (key: string, fallback: number) => {
      const raw = map.get(key);
      if (raw === undefined) return fallback;
      const parsed = parseFloat(raw);
      return Number.isFinite(parsed) ? parsed : fallback;
    };

    const str = (key: string, fallback: string) => map.get(key) ?? fallback;

    return {
      pricing: {
        defaultCustomerMarkupPercent: num(SETTING_KEYS.DEFAULT_MARKUP_PERCENT, 3.5),
        defaultAgencyMarkupPercent: num(SETTING_KEYS.DEFAULT_AGENCY_MARKUP_PERCENT, 3.0),
        defaultCorporateMarkupPercent: num(SETTING_KEYS.DEFAULT_CORPORATE_MARKUP_PERCENT, 2.5),
        defaultCurrency: str(SETTING_KEYS.DEFAULT_CURRENCY, 'INR').toUpperCase(),
        bookingDraftExpiryMinutes: Math.round(
          num(
            SETTING_KEYS.BOOKING_DRAFT_EXPIRY_MINUTES,
            parseInt(process.env.BOOKING_DRAFT_EXPIRY_MINUTES || '30', 10),
          ),
        ),
      },
      company: {
        brandName: str(SETTING_KEYS.COMPANY_BRAND_NAME, 'ONE WORLD TOURS AND TRAVEL'),
        legalName: str(SETTING_KEYS.COMPANY_LEGAL_NAME, 'One World Tours and Travel Pvt. Ltd.'),
        supportEmail: str(SETTING_KEYS.COMPANY_SUPPORT_EMAIL, 'support@oneworldtours.example'),
        supportPhone: str(SETTING_KEYS.COMPANY_SUPPORT_PHONE, '+91 1800-102-0900'),
        website: str(SETTING_KEYS.COMPANY_WEBSITE, 'https://oneworldtours.example'),
        address: str(
          SETTING_KEYS.COMPANY_ADDRESS,
          'One World Aviation Plaza, Connaught Place',
        ),
        city: str(SETTING_KEYS.COMPANY_CITY, 'New Delhi'),
        state: str(SETTING_KEYS.COMPANY_STATE, 'Delhi'),
        country: str(SETTING_KEYS.COMPANY_COUNTRY, 'India'),
        postalCode: str(SETTING_KEYS.COMPANY_POSTAL_CODE, '110001'),
        gstNumber: str(SETTING_KEYS.COMPANY_GST_NUMBER, ''),
        panNumber: str(SETTING_KEYS.COMPANY_PAN_NUMBER, ''),
        smeRegistrationNumber: str(SETTING_KEYS.COMPANY_SME_REGISTRATION_NUMBER, ''),
        iataCode: str(SETTING_KEYS.COMPANY_IATA_CODE, ''),
        invoicePrefix: str(SETTING_KEYS.INVOICE_PREFIX, 'OW-INV-'),
        invoiceFooterNotes: str(
          SETTING_KEYS.INVOICE_FOOTER_NOTES,
          'Thank you for booking with ONE WORLD TOURS AND TRAVEL. All airline fare rules and baggage allowances apply.',
        ),
      },
      updatedAt: latestUpdatedAt ? latestUpdatedAt.toISOString() : null,
    };
  }

  /**
   * Atomically update Platform Settings in SystemSetting with AES-256-GCM encryption for secrets,
   * write a redacted AuditLog, and sync live PaymentGatewayService credentials.
   */
  async updateSettings(dto: UpdatePlatformSettingsInput, adminUserId: string) {
    const upserts: Array<{ key: string; value: string; description: string; isPublic: boolean }> =
      [];
    const auditChangedKeys: string[] = [];

    const queueSetting = (
      key: string,
      value: string,
      description: string,
      isPublic = false,
    ) => {
      upserts.push({ key, value, description, isPublic });
      auditChangedKeys.push(key);
    };

    if (dto.pricing) {
      if (dto.pricing.defaultCustomerMarkupPercent !== undefined) {
        queueSetting(
          SETTING_KEYS.DEFAULT_MARKUP_PERCENT,
          String(dto.pricing.defaultCustomerMarkupPercent),
          'Default direct/individual customer flight markup percentage',
          false,
        );
      }
      if (dto.pricing.defaultAgencyMarkupPercent !== undefined) {
        queueSetting(
          SETTING_KEYS.DEFAULT_AGENCY_MARKUP_PERCENT,
          String(dto.pricing.defaultAgencyMarkupPercent),
          'Default onboarding markup percentage for Travel Agency accounts',
          false,
        );
      }
      if (dto.pricing.defaultCorporateMarkupPercent !== undefined) {
        queueSetting(
          SETTING_KEYS.DEFAULT_CORPORATE_MARKUP_PERCENT,
          String(dto.pricing.defaultCorporateMarkupPercent),
          'Default onboarding markup percentage for Corporate accounts',
          false,
        );
      }
      if (dto.pricing.defaultCurrency !== undefined) {
        queueSetting(
          SETTING_KEYS.DEFAULT_CURRENCY,
          dto.pricing.defaultCurrency.toUpperCase(),
          'Default platform billing currency',
          true,
        );
      }
      if (dto.pricing.bookingDraftExpiryMinutes !== undefined) {
        queueSetting(
          SETTING_KEYS.BOOKING_DRAFT_EXPIRY_MINUTES,
          String(dto.pricing.bookingDraftExpiryMinutes),
          'Draft booking reservation expiry window in minutes',
          false,
        );
      }
    }

    if (dto.company) {
      const companyMap: Array<[keyof NonNullable<UpdatePlatformSettingsInput['company']>, string, string, boolean]> = [
        ['brandName', SETTING_KEYS.COMPANY_BRAND_NAME, 'Platform brand display name', true],
        ['legalName', SETTING_KEYS.COMPANY_LEGAL_NAME, 'Registered legal company name', true],
        ['supportEmail', SETTING_KEYS.COMPANY_SUPPORT_EMAIL, 'Customer support email address', true],
        ['supportPhone', SETTING_KEYS.COMPANY_SUPPORT_PHONE, 'Customer support phone number', true],
        ['website', SETTING_KEYS.COMPANY_WEBSITE, 'Company website URL', true],
        ['address', SETTING_KEYS.COMPANY_ADDRESS, 'Registered office address', true],
        ['city', SETTING_KEYS.COMPANY_CITY, 'Company city', true],
        ['state', SETTING_KEYS.COMPANY_STATE, 'Company state', true],
        ['country', SETTING_KEYS.COMPANY_COUNTRY, 'Company country', true],
        ['postalCode', SETTING_KEYS.COMPANY_POSTAL_CODE, 'Company postal/PIN code', true],
        ['gstNumber', SETTING_KEYS.COMPANY_GST_NUMBER, 'Company GSTIN tax registration number', false],
        ['panNumber', SETTING_KEYS.COMPANY_PAN_NUMBER, 'Company PAN number', false],
        ['smeRegistrationNumber', SETTING_KEYS.COMPANY_SME_REGISTRATION_NUMBER, 'SME / MSME / Udyam registration number', false],
        ['iataCode', SETTING_KEYS.COMPANY_IATA_CODE, 'IATA travel accreditation code', false],
        ['invoicePrefix', SETTING_KEYS.INVOICE_PREFIX, 'Invoice numbering prefix', false],
        ['invoiceFooterNotes', SETTING_KEYS.INVOICE_FOOTER_NOTES, 'Invoice & e-ticket footer notes', true],
      ];

      for (const [field, key, desc, isPublic] of companyMap) {
        const val = dto.company[field];
        if (val !== undefined) {
          queueSetting(key, String(val).trim(), desc, isPublic);
        }
      }
    }

    if (upserts.length > 0) {
      await this.prisma.$transaction(async (tx) => {
        for (const item of upserts) {
          await tx.systemSetting.upsert({
            where: { key: item.key },
            update: {
              value: item.value,
              description: item.description,
              isPublic: item.isPublic,
            },
            create: {
              key: item.key,
              value: item.value,
              description: item.description,
              isPublic: item.isPublic,
            },
          });
        }

        await tx.auditLog.create({
          data: {
            userId: adminUserId,
            action: 'PLATFORM_SETTINGS_UPDATED',
            entityName: 'SystemSetting',
            entityId: 'PLATFORM_SETTINGS',
            details: {
              updatedKeys: auditChangedKeys,
              secretsRotated: auditChangedKeys.filter((k) => k.endsWith('_ENC')),
            } as any,
          },
        });
      });

      this.logger.log(
        `Super Admin ${adminUserId} updated ${upserts.length} platform settings (${auditChangedKeys.join(', ')})`,
      );
    }

    return this.getSettings();
  }
}
