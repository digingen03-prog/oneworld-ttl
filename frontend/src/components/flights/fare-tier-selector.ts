import type { FareOptionFlight } from './fare-options-modal';

export type FareTierLabel = 'LOW' | 'MEDIUM' | 'HIGH';

export interface TieredFareOption {
  tier: FareTierLabel;
  option: FareOptionFlight;
  totalPrice: number;
  priceDiffFromLow: number;
}

export function getFareBenefitSignature(opt: FareOptionFlight): string {
  const fam = (opt.fareClassification || 'STANDARD').trim().toUpperCase();
  const fc = (opt.fareClass || '').trim().toUpperCase();
  const fb = (opt.fareBasisCode || '').trim().toUpperCase();
  const bag = (opt.baggageAllowance || opt.segments?.[0]?.baggageAllowance || '')
    .trim()
    .toUpperCase();
  const cab = (opt.cabinBaggage || opt.segments?.[0]?.cabinBaggage || '')
    .trim()
    .toUpperCase();
  const cancel = (opt.cancellationSummary || '').trim().toUpperCase();
  const change = (opt.dateChangeSummary || '').trim().toUpperCase();
  const inc = (opt.fareInclusions || [])
    .filter((item) => /-\s*included/i.test(item) || /non[-\s]?/i.test(item))
    .join('|')
    .toUpperCase();
  return `${fam}::${fc}::${fb}::${opt.refundable}::${bag}::${cab}::${cancel}::${change}::${inc}`;
}

/**
 * Deduplicate offers with identical ResultIndex or equivalent visible fare benefits/conditions,
 * always keeping the cheapest valid representative offer without discarding any provider fields.
 */
export function deduplicateEquivalentFares(
  fareOptions: FareOptionFlight[],
  returnPrice = 0,
): FareOptionFlight[] {
  const seenResultIndex = new Set<string>();
  const sortedByPrice = [...fareOptions]
    .filter((opt) => {
      if (!opt?.resultIndex || seenResultIndex.has(opt.resultIndex)) return false;
      seenResultIndex.add(opt.resultIndex);
      return true;
    })
    .sort(
      (a, b) =>
        Number(a.fare?.totalSellingPrice || 0) +
        returnPrice -
        (Number(b.fare?.totalSellingPrice || 0) + returnPrice),
    );

  const byBenefitSignature = new Map<string, FareOptionFlight>();
  for (const opt of sortedByPrice) {
    const sig = getFareBenefitSignature(opt);
    if (!byBenefitSignature.has(sig)) {
      byBenefitSignature.set(sig, opt);
    }
  }

  return Array.from(byBenefitSignature.values());
}

function scoreBenefitRichness(opt: FareOptionFlight, lowOption: FareOptionFlight): number {
  let score = 0;
  const inclusions = opt.fareInclusions || [];
  const isSeriesRestricted = inclusions.some((i) =>
    /non[-\s]?refund|non[-\s]?change|series fare/i.test(i),
  );
  if (isSeriesRestricted) score -= 5;
  if (opt.refundable && !lowOption.refundable) score += 3;
  if (!opt.refundable) score -= 2;

  // Lower cancellation or date-change fees (e.g., Corporate ₹199/₹99 or Nil)
  if (/nil|free|zero/i.test(opt.dateChangeSummary || '')) score += 4;
  if (/inr\s*(99|199|299|499|500)\b/i.test(opt.cancellationSummary || '')) score += 3;

  // Extra included perks (Lounge Pass, Meal, Priority Check-in, Seat)
  if (opt.isFreeMealAvailable) score += 2;
  const includedCount = inclusions.filter((i) => /-\s*included/i.test(i)).length;
  score += includedCount * 2;

  // Distinct baggage allowance if larger than LOW
  const lowBagMatch = String(lowOption.baggageAllowance || '').match(/(\d+)/);
  const optBagMatch = String(opt.baggageAllowance || '').match(/(\d+)/);
  if (lowBagMatch && optBagMatch && Number(optBagMatch[1]) > Number(lowBagMatch[1])) {
    score += 3;
  }

  // Meaningful distinct fare family name over LOW
  if (
    opt.fareClassification &&
    lowOption.fareClassification &&
    opt.fareClassification.toLowerCase() !== lowOption.fareClassification.toLowerCase()
  ) {
    score += 1;
  }

  return score;
}

/**
 * Selects up to three genuinely distinct fare options: LOW, MEDIUM, and HIGH.
 * Never manufactures options by duplicating the same fare when fewer than 3 exist.
 */
export function selectThreeTierFareOptions(
  fareOptions: FareOptionFlight[],
  returnFlight?: FareOptionFlight | null,
): {
  tiers: TieredFareOption[];
  rawCount: number;
  distinctCount: number;
} {
  const returnPrice = Number(returnFlight?.fare?.totalSellingPrice || 0);
  const distinct = deduplicateEquivalentFares(fareOptions, returnPrice);
  const getTotal = (o: FareOptionFlight) =>
    Math.round((Number(o.fare?.totalSellingPrice || 0) + returnPrice) * 100) / 100;

  if (distinct.length === 0) {
    return { tiers: [], rawCount: fareOptions.length, distinctCount: 0 };
  }

  if (distinct.length === 1) {
    return {
      tiers: [{ tier: 'LOW', option: distinct[0], totalPrice: getTotal(distinct[0]), priceDiffFromLow: 0 }],
      rawCount: fareOptions.length,
      distinctCount: 1,
    };
  }

  const low = distinct[0];
  const lowPrice = getTotal(low);

  if (distinct.length === 2) {
    const second = distinct[1];
    const secondPrice = getTotal(second);
    return {
      tiers: [
        { tier: 'LOW', option: low, totalPrice: lowPrice, priceDiffFromLow: 0 },
        {
          tier: 'HIGH',
          option: second,
          totalPrice: secondPrice,
          priceDiffFromLow: Math.round((secondPrice - lowPrice) * 100) / 100,
        },
      ],
      rawCount: fareOptions.length,
      distinctCount: 2,
    };
  }

  // 3 or more distinct fare families: pick LOW (cheapest), HIGH (highest distinct fare), and MEDIUM (best balanced value in between)
  const high = distinct[distinct.length - 1];
  const middleCandidates = distinct.slice(1, distinct.length - 1);
  const bestMedium = [...middleCandidates].sort((a, b) => {
    const scoreDiff = scoreBenefitRichness(b, low) - scoreBenefitRichness(a, low);
    if (scoreDiff !== 0) return scoreDiff;
    return getTotal(a) - getTotal(b);
  })[0];

  const mediumPrice = getTotal(bestMedium);
  const highPrice = getTotal(high);

  return {
    tiers: [
      { tier: 'LOW', option: low, totalPrice: lowPrice, priceDiffFromLow: 0 },
      {
        tier: 'MEDIUM',
        option: bestMedium,
        totalPrice: mediumPrice,
        priceDiffFromLow: Math.round((mediumPrice - lowPrice) * 100) / 100,
      },
      {
        tier: 'HIGH',
        option: high,
        totalPrice: highPrice,
        priceDiffFromLow: Math.round((highPrice - lowPrice) * 100) / 100,
      },
    ],
    rawCount: fareOptions.length,
    distinctCount: distinct.length,
  };
}
