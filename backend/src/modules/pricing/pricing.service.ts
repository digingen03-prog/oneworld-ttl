import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { PricingRuleInput } from '../../common/validation';

export interface PriceCalculationParams {
  businessAccountId?: string | null;
  airlineCode?: string;
  origin?: string;
  destination?: string;
  providerBaseFare: number;
  providerTaxes: number;
  currency?: string;
  /**
   * When true (server-derived strictly for Super Admin direct bookings),
   * skips all markup rules and returns the exact original provider fare (0% markup).
   */
  waiveMarkup?: boolean;
}

export interface CalculatedPriceBreakdown {
  providerBaseFare: number;
  providerTaxes: number;
  providerTotalFare: number;
  markupType: 'PERCENTAGE' | 'FIXED';
  markupPercentage: number;
  markupAmount: number;
  sellingPrice: number;
  ruleApplied: string;
  currency: string;
}

function roundMoney(v: number): number {
  return Math.round((Number(v) || 0) * 100) / 100;
}

@Injectable()
export class PricingService {
  private readonly logger = new Logger(PricingService.name);

  constructor(private readonly prisma: PrismaService) {}

  private buildEffectiveDateWhere(now: Date) {
    return {
      isActive: true,
      OR: [{ effectiveFrom: null }, { effectiveFrom: { lte: now } }],
      AND: [
        {
          OR: [{ effectiveTo: null }, { effectiveTo: { gte: now } }],
        },
      ],
    };
  }

  private applyRuleToFare(
    providerTotalFare: number,
    rule: {
      markupType?: string | null;
      markupValue: any;
      minMarkup?: any;
      maxMarkup?: any;
    },
  ): { markupType: 'PERCENTAGE' | 'FIXED'; markupPercentage: number; markupAmount: number } {
    const type: 'PERCENTAGE' | 'FIXED' =
      String(rule.markupType || 'PERCENTAGE').toUpperCase() === 'FIXED'
        ? 'FIXED'
        : 'PERCENTAGE';
    const rawValue = Number(rule.markupValue) || 0;

    let computedMarkup =
      type === 'FIXED' ? rawValue : providerTotalFare * (rawValue / 100);

    if (rule.minMarkup !== null && rule.minMarkup !== undefined) {
      computedMarkup = Math.max(computedMarkup, Number(rule.minMarkup));
    }
    if (rule.maxMarkup !== null && rule.maxMarkup !== undefined) {
      computedMarkup = Math.min(computedMarkup, Number(rule.maxMarkup));
    }

    const markupAmount = roundMoney(Math.max(0, computedMarkup));
    const markupPercentage =
      type === 'PERCENTAGE'
        ? rawValue
        : providerTotalFare > 0
          ? roundMoney((markupAmount / providerTotalFare) * 100)
          : 0;

    return {
      markupType: type,
      markupPercentage,
      markupAmount,
    };
  }

  /**
   * Determine applicable markup and calculate decimal-safe selling price.
   * Priority:
   * 1. Account + Origin/Destination route rule
   * 2. Account + Airline code rule
   * 3. Business account default markup
   * 4. Global route/airline rule (if configured for non-account/fallback) -> System default markup
   */
  async calculatePrice(params: PriceCalculationParams): Promise<CalculatedPriceBreakdown> {
    const providerBaseFare = roundMoney(params.providerBaseFare);
    const providerTaxes = roundMoney(params.providerTaxes);
    const providerTotalFare = roundMoney(providerBaseFare + providerTaxes);
    const currency = (params.currency || 'INR').toUpperCase();

    if (params.waiveMarkup) {
      return {
        providerBaseFare,
        providerTaxes,
        providerTotalFare,
        markupType: 'PERCENTAGE',
        markupPercentage: 0,
        markupAmount: 0,
        sellingPrice: providerTotalFare,
        ruleApplied: 'SUPER_ADMIN_ORIGINAL_FARE',
        currency,
      };
    }

    let markupType: 'PERCENTAGE' | 'FIXED' = 'PERCENTAGE';
    let markupPercentage = 3.5; // fallback platform default
    let markupAmount: number | null = null;
    let ruleApplied = 'PLATFORM_DEFAULT';

    const now = new Date();
    const effectiveWhere = this.buildEffectiveDateWhere(now);

    // 1. Account + Origin/Destination route rule (preferring exact airline match if present)
    if (params.businessAccountId && params.origin && params.destination) {
      const routeRule = await this.prisma.pricingRule.findFirst({
        where: {
          businessAccountId: params.businessAccountId,
          origin: params.origin.toUpperCase(),
          destination: params.destination.toUpperCase(),
          ...(params.airlineCode
            ? {
                OR: [
                  { airlineCode: params.airlineCode.toUpperCase() },
                  { airlineCode: null },
                ],
              }
            : { airlineCode: null }),
          ...effectiveWhere,
        },
        orderBy: [{ airlineCode: 'desc' }, { priority: 'desc' }, { createdAt: 'desc' }],
      });

      if (routeRule) {
        const applied = this.applyRuleToFare(providerTotalFare, routeRule);
        markupType = applied.markupType;
        markupPercentage = applied.markupPercentage;
        markupAmount = applied.markupAmount;
        ruleApplied = `ACCOUNT_ROUTE_RULE: ${routeRule.name}`;
      }
    }

    // 2. Account + Airline code rule (strictly non-route-specific)
    if (ruleApplied === 'PLATFORM_DEFAULT' && params.businessAccountId && params.airlineCode) {
      const airlineRule = await this.prisma.pricingRule.findFirst({
        where: {
          businessAccountId: params.businessAccountId,
          airlineCode: params.airlineCode.toUpperCase(),
          origin: null,
          destination: null,
          ...effectiveWhere,
        },
        orderBy: [{ priority: 'desc' }, { createdAt: 'desc' }],
      });

      if (airlineRule) {
        const applied = this.applyRuleToFare(providerTotalFare, airlineRule);
        markupType = applied.markupType;
        markupPercentage = applied.markupPercentage;
        markupAmount = applied.markupAmount;
        ruleApplied = `ACCOUNT_AIRLINE_RULE: ${airlineRule.name}`;
      }
    }

    // 3. Business account default markup
    if (ruleApplied === 'PLATFORM_DEFAULT' && params.businessAccountId) {
      const account = await this.prisma.businessAccount.findUnique({
        where: { id: params.businessAccountId },
        select: { markupPercentage: true, name: true },
      });

      if (account && account.markupPercentage !== null && account.markupPercentage !== undefined) {
        markupType = 'PERCENTAGE';
        markupPercentage = Number(account.markupPercentage);
        markupAmount = roundMoney(providerTotalFare * (markupPercentage / 100));
        ruleApplied = `ACCOUNT_DEFAULT: ${account.name} (${markupPercentage}%)`;
      }
    }

    // 4a. Global route or airline rule (businessAccountId = null) for retail/default bookings
    if (ruleApplied === 'PLATFORM_DEFAULT' && params.origin && params.destination) {
      const globalRouteRule = await this.prisma.pricingRule.findFirst({
        where: {
          businessAccountId: null,
          origin: params.origin.toUpperCase(),
          destination: params.destination.toUpperCase(),
          ...effectiveWhere,
        },
        orderBy: [{ priority: 'desc' }, { createdAt: 'desc' }],
      });

      if (globalRouteRule) {
        const applied = this.applyRuleToFare(providerTotalFare, globalRouteRule);
        markupType = applied.markupType;
        markupPercentage = applied.markupPercentage;
        markupAmount = applied.markupAmount;
        ruleApplied = `GLOBAL_ROUTE_RULE: ${globalRouteRule.name}`;
      }
    }

    if (ruleApplied === 'PLATFORM_DEFAULT' && params.airlineCode) {
      const globalAirlineRule = await this.prisma.pricingRule.findFirst({
        where: {
          businessAccountId: null,
          airlineCode: params.airlineCode.toUpperCase(),
          origin: null,
          destination: null,
          ...effectiveWhere,
        },
        orderBy: [{ priority: 'desc' }, { createdAt: 'desc' }],
      });

      if (globalAirlineRule) {
        const applied = this.applyRuleToFare(providerTotalFare, globalAirlineRule);
        markupType = applied.markupType;
        markupPercentage = applied.markupPercentage;
        markupAmount = applied.markupAmount;
        ruleApplied = `GLOBAL_AIRLINE_RULE: ${globalAirlineRule.name}`;
      }
    }

    // 4a-iii. Catch-all global PricingRule (no account, no route, no airline)
    if (ruleApplied === 'PLATFORM_DEFAULT') {
      const globalDefaultRule = await this.prisma.pricingRule.findFirst({
        where: {
          businessAccountId: null,
          origin: null,
          destination: null,
          airlineCode: null,
          ...effectiveWhere,
        },
        orderBy: [{ priority: 'desc' }, { createdAt: 'desc' }],
      });

      if (globalDefaultRule) {
        const applied = this.applyRuleToFare(providerTotalFare, globalDefaultRule);
        markupType = applied.markupType;
        markupPercentage = applied.markupPercentage;
        markupAmount = applied.markupAmount;
        ruleApplied = `GLOBAL_RULE: ${globalDefaultRule.name}`;
      }
    }

    // 4b. System default markup setting
    if (ruleApplied === 'PLATFORM_DEFAULT') {
      const setting = await this.prisma.systemSetting.findUnique({
        where: { key: 'DEFAULT_MARKUP_PERCENT' },
      });
      if (setting && setting.value) {
        const val = parseFloat(setting.value);
        if (!isNaN(val)) {
          markupPercentage = val;
          ruleApplied = `SYSTEM_SETTING (${markupPercentage}%)`;
        }
      }
    }

    const finalMarkupAmount =
      markupAmount !== null
        ? roundMoney(markupAmount)
        : roundMoney(providerTotalFare * (markupPercentage / 100));
    const sellingPrice = roundMoney(providerTotalFare + finalMarkupAmount);

    return {
      providerBaseFare,
      providerTaxes,
      providerTotalFare,
      markupType,
      markupPercentage,
      markupAmount: finalMarkupAmount,
      sellingPrice,
      ruleApplied,
      currency,
    };
  }

  // --- CRUD for Pricing Rules ---
  async getPricingRules(businessAccountId?: string) {
    return this.prisma.pricingRule.findMany({
      where: businessAccountId ? { businessAccountId } : {},
      include: {
        businessAccount: {
          select: {
            id: true,
            code: true,
            name: true,
          },
        },
      },
      orderBy: [{ priority: 'desc' }, { createdAt: 'desc' }],
    });
  }

  async createPricingRule(dto: PricingRuleInput) {
    return this.prisma.pricingRule.create({
      data: {
        name: dto.name,
        businessAccountId: dto.businessAccountId || null,
        markupType: dto.markupType,
        markupValue: dto.markupValue,
        appliesToRole: dto.appliesToRole,
        airlineCode: dto.airlineCode ? dto.airlineCode.toUpperCase() : null,
        origin: dto.origin ? dto.origin.toUpperCase() : null,
        destination: dto.destination ? dto.destination.toUpperCase() : null,
        priority: dto.priority,
        minMarkup: dto.minMarkup ?? null,
        maxMarkup: dto.maxMarkup ?? null,
        effectiveFrom: dto.effectiveFrom ? new Date(dto.effectiveFrom) : null,
        effectiveTo: dto.effectiveTo ? new Date(dto.effectiveTo) : null,
        isActive: dto.isActive,
      },
    });
  }

  async updatePricingRule(id: string, dto: Partial<PricingRuleInput>) {
    return this.prisma.pricingRule.update({
      where: { id },
      data: {
        ...(dto.name && { name: dto.name }),
        ...(dto.businessAccountId !== undefined && { businessAccountId: dto.businessAccountId }),
        ...(dto.markupType && { markupType: dto.markupType }),
        ...(dto.markupValue !== undefined && { markupValue: dto.markupValue }),
        ...(dto.appliesToRole !== undefined && { appliesToRole: dto.appliesToRole }),
        ...(dto.airlineCode !== undefined && {
          airlineCode: dto.airlineCode ? dto.airlineCode.toUpperCase() : null,
        }),
        ...(dto.origin !== undefined && {
          origin: dto.origin ? dto.origin.toUpperCase() : null,
        }),
        ...(dto.destination !== undefined && {
          destination: dto.destination ? dto.destination.toUpperCase() : null,
        }),
        ...(dto.priority !== undefined && { priority: dto.priority }),
        ...(dto.minMarkup !== undefined && { minMarkup: dto.minMarkup }),
        ...(dto.maxMarkup !== undefined && { maxMarkup: dto.maxMarkup }),
        ...(dto.effectiveFrom !== undefined && {
          effectiveFrom: dto.effectiveFrom ? new Date(dto.effectiveFrom) : null,
        }),
        ...(dto.effectiveTo !== undefined && {
          effectiveTo: dto.effectiveTo ? new Date(dto.effectiveTo) : null,
        }),
        ...(dto.isActive !== undefined && { isActive: dto.isActive }),
      },
    });
  }

  async deletePricingRule(id: string) {
    return this.prisma.pricingRule.delete({
      where: { id },
    });
  }
}
