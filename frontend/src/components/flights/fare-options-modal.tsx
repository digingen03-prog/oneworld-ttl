'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  Luggage,
  Briefcase,
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  FileText,
  ArrowRight,
  Sparkles,
  CalendarClock,
  Ban,
  Clock,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { AirlineLogo } from './airline-logo';
import { formatCurrency } from '@/lib/utils';
import { apiClient } from '@/lib/api-client';
import { selectThreeTierFareOptions, type FareTierLabel } from './fare-tier-selector';

export interface FareOptionFlight {
  resultIndex: string;
  traceId: string;
  airlineCode: string;
  airlineName: string;
  flightNumber: string;
  isLcc: boolean;
  refundable: boolean;
  fareClassification?: string | null;
  fareClass?: string | null;
  fareBasisCode?: string | null;
  fareInclusions?: string[];
  isFreeMealAvailable?: boolean;
  seatsRemaining?: number | null;
  cancellationSummary?: string | null;
  dateChangeSummary?: string | null;
  supplierFeedId?: string | null;
  baggageAllowance?: string | null;
  cabinBaggage?: string | null;
  miniFareRules?: any[] | null;
  airlineRemark?: string | null;
  departure: { airport: string; airportName?: string; terminal?: string; time: string };
  arrival: { airport: string; airportName?: string; terminal?: string; time: string };
  durationMinutes: number;
  stops: number;
  fare: {
    customerBaseFare?: number;
    providerBase?: number;
    taxes: number;
    markup?: number;
    totalSellingPrice: number;
    currency: string;
  };
  segments: any[];
  returnLeg?: any;
}

interface FareOptionsModalProps {
  open: boolean;
  onClose: () => void;
  fareOptions: FareOptionFlight[];
  returnFlight?: FareOptionFlight | null;
  businessAccountId?: string;
  waiveMarkup?: boolean;
  onProceed: (params: {
    selectedFlight: FareOptionFlight;
    returnFlight: FareOptionFlight | null;
    quoteData: any;
    rulesData: any;
    ssrData: any;
  }) => void;
}

function formatShortTime(isoString?: string): string {
  if (!isoString) return '--:--';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '--:--';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
}

function formatDurationCompact(mins?: number): string {
  if (!mins || mins <= 0) return '';
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

function getTierBadgeStyle(tier: FareTierLabel): string {
  switch (tier) {
    case 'LOW':
      return 'bg-emerald-50 text-emerald-700 border border-emerald-200/90';
    case 'MEDIUM':
      return 'bg-brand-50 text-brand-700 border border-brand-200/90';
    case 'HIGH':
      return 'bg-slate-900 text-white border border-slate-900';
  }
}

function getTierDotStyle(tier: FareTierLabel): string {
  switch (tier) {
    case 'LOW':
      return 'bg-emerald-500';
    case 'MEDIUM':
      return 'bg-brand-600';
    case 'HIGH':
      return 'bg-amber-400';
  }
}

function getTierDisplayLabel(tier: FareTierLabel): string {
  switch (tier) {
    case 'LOW':
      return 'OW – Cheapest';
    case 'MEDIUM':
      return 'MEDIUM – Recommended';
    case 'HIGH':
      return 'HIGH – Premium';
  }
}

function getIncludedPerks(opt: FareOptionFlight): string[] {
  const perks: string[] = [];
  if (opt.isFreeMealAvailable) perks.push('Free Meal');
  for (const raw of opt.fareInclusions || []) {
    if (!raw) continue;
    // Skip negative/restriction notices and non-included items
    if (
      /non[-\s]?(refund|change|void)|excluded|not\s+(included|permitted|applicable)|chargeable|no\s+show|web\s+check-?in|names?\s+may\s+appear/i.test(
        raw,
      )
    ) {
      continue;
    }
    const isExplicitIncluded = /-\s*included/i.test(raw);
    const clean = raw.replace(/-\s*included/i, '').trim();
    if (!clean || clean.length > 28) continue;
    if (
      isExplicitIncluded ||
      /\b(meal|seat|lounge|priority|baggage|cancel|change|flex)\b/i.test(clean)
    ) {
      if (!perks.some((p) => p.toLowerCase().includes(clean.toLowerCase()))) {
        perks.push(clean);
      }
    }
  }
  return perks.slice(0, 4);
}

/**
 * Compact MakeMyTrip-inspired 3-tier (LOW / MEDIUM / HIGH) Fare Options Modal.
 * Deduplicates equivalent-benefit supplier feeds, fits in a single desktop row without scrolling,
 * and revalidates the selected offer live via backend TBO FareQuote before continuing.
 */
export function FareOptionsModal({
  open,
  onClose,
  fareOptions,
  returnFlight = null,
  businessAccountId,
  waiveMarkup,
  onProceed,
}: FareOptionsModalProps) {
  const { tiers, rawCount, distinctCount } = useMemo(
    () => selectThreeTierFareOptions(fareOptions, returnFlight),
    [fareOptions, returnFlight],
  );

  const [selectedIdx, setSelectedIdx] = useState<string>(tiers[0]?.option.resultIndex || '');
  const [revalidating, setRevalidating] = useState(false);
  const [quoteData, setQuoteData] = useState<any>(null);
  const [rulesData, setRulesData] = useState<any>(null);
  const [ssrData, setSsrData] = useState<any>(null);
  const [priceChangedAlert, setPriceChangedAlert] = useState<{
    oldPrice: number;
    newPrice: number;
  } | null>(null);
  const [priceChangeAccepted, setPriceChangeAccepted] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  const [showFullRules, setShowFullRules] = useState(false);

  const selectedTier =
    tiers.find((t) => t.option.resultIndex === selectedIdx) || tiers[0] || null;
  const selectedOption = selectedTier?.option || null;

  useEffect(() => {
    if (!open || !tiers.length) return;
    setSelectedIdx(tiers[0].option.resultIndex);
    setShowFullRules(false);
  }, [open, tiers]);

  useEffect(() => {
    if (!open || !selectedOption) return;
    let cancelled = false;

    const revalidate = async () => {
      setRevalidating(true);
      setError(null);
      setPriceChangedAlert(null);
      setPriceChangeAccepted(true);
      setQuoteData(null);
      setRulesData(null);
      setSsrData(null);

      try {
        const [qRes, rRes, sRes] = await Promise.all([
          apiClient.post('/flights/fare-quote', {
            traceId: selectedOption.traceId,
            resultIndex: selectedOption.resultIndex,
            ...(returnFlight?.resultIndex ? { returnResultIndex: returnFlight.resultIndex } : {}),
            ...(businessAccountId ? { businessAccountId } : {}),
            ...(waiveMarkup ? { waiveMarkup: true } : {}),
          }),
          apiClient
            .post('/flights/fare-rules', {
              traceId: selectedOption.traceId,
              resultIndex: selectedOption.resultIndex,
            })
            .catch(() => null),
          apiClient
            .post('/flights/ssr', {
              traceId: selectedOption.traceId,
              resultIndex: selectedOption.resultIndex,
            })
            .catch(() => null),
        ]);

        if (cancelled) return;
        const q = (qRes as any)?.data || qRes;
        const r = (rRes as any)?.data || rRes;
        const s = (sRes as any)?.data || sRes;

        setQuoteData(q);
        setRulesData(r);
        setSsrData(s);

        const displayedTotal =
          Number(selectedOption.fare.totalSellingPrice || 0) +
          Number(returnFlight?.fare?.totalSellingPrice || 0);
        const verifiedTotal = Number(q?.fare?.totalSellingPrice || displayedTotal);

        if (q?.isPriceChanged && Math.abs(verifiedTotal - displayedTotal) > 1) {
          setPriceChangedAlert({ oldPrice: displayedTotal, newPrice: verifiedTotal });
          setPriceChangeAccepted(false);
        }
      } catch (err: any) {
        if (!cancelled) {
          setError(
            err?.message ||
              'Unable to revalidate live airline fare. This fare option may have expired.',
          );
        }
      } finally {
        if (!cancelled) setRevalidating(false);
      }
    };

    revalidate();
    return () => {
      cancelled = true;
    };
  }, [open, selectedOption?.resultIndex, returnFlight?.resultIndex, retryCount]);

  if (!open || !selectedOption) return null;

  const currency = quoteData?.fare?.currency || selectedOption.fare.currency || 'INR';
  const verifiedTotal =
    quoteData?.fare?.totalSellingPrice ??
    Number(selectedOption.fare.totalSellingPrice || 0) +
      Number(returnFlight?.fare?.totalSellingPrice || 0);

  const hasMeals = Boolean(ssrData?.meals?.length || ssrData?.Response?.MealDynamic?.length);
  const hasBaggageAddons = Boolean(ssrData?.baggage?.length || ssrData?.Response?.Baggage?.length);
  const hasSeats = Boolean(ssrData?.seats?.length || ssrData?.Response?.SeatDynamic?.length);
  const fareRuleItems: any[] = Array.isArray(rulesData?.fareRules) ? rulesData.fareRules : [];

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Fare Options"
    >
      <div className="bg-white w-full max-w-5xl rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[94vh]">
        {/* Compact Header */}
        <div className="px-4 sm:px-5 py-3 bg-slate-900 text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <AirlineLogo
              airlineCode={selectedOption.airlineCode}
              airlineName={selectedOption.airlineName}
              size="sm"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-sm sm:text-base font-bold truncate">
                  {selectedOption.airlineName} ({selectedOption.flightNumber}) ·{' '}
                  {selectedOption.departure.airport} → {selectedOption.arrival.airport}
                  {returnFlight
                    ? ` & ${returnFlight.departure.airport} → ${returnFlight.arrival.airport}`
                    : ''}
                </h2>
              </div>
              <div className="text-[11px] text-slate-300 flex flex-wrap items-center gap-x-3 gap-y-0.5">
                <span className="font-mono">
                  {formatShortTime(selectedOption.departure.time)} →{' '}
                  {formatShortTime(selectedOption.arrival.time)}
                </span>
                <span className="inline-flex items-center gap-1">
                  <Clock className="w-3 h-3" />
                  {formatDurationCompact(selectedOption.durationMinutes)}
                </span>
                <span>
                  {selectedOption.stops === 0
                    ? 'Non-stop'
                    : `${selectedOption.stops} stop${selectedOption.stops > 1 ? 's' : ''}`}
                </span>
                {rawCount > distinctCount && (
                  <span className="text-emerald-300">
                    · {rawCount - distinctCount} duplicate feed{rawCount - distinctCount > 1 ? 's' : ''} merged
                  </span>
                )}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close fare options"
            className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Main Content (Compact 3-Column Row on Desktop, Scrolls Gracefully on Short Viewports) */}
        <div className="p-4 sm:p-5 space-y-3.5 overflow-y-auto min-h-0 flex-1">
          <div
            className={`grid gap-3.5 ${
              tiers.length === 3
                ? 'grid-cols-1 md:grid-cols-3'
                : tiers.length === 2
                  ? 'grid-cols-1 md:grid-cols-2'
                  : 'grid-cols-1 max-w-lg mx-auto'
            }`}
          >
            {tiers.map(({ tier, option: opt, totalPrice, priceDiffFromLow }, tierIndex) => {
              const isSelected = opt.resultIndex === selectedOption.resultIndex;
              const familyName =
                opt.fareClassification ||
                (opt.refundable ? 'Flexible Fare' : 'Standard Fare');
              const cabinBag =
                opt.cabinBaggage || opt.segments?.[0]?.cabinBaggage || 'Per airline policy';
              const checkinBag =
                opt.baggageAllowance || opt.segments?.[0]?.baggageAllowance || 'Check Fare Rules';
              const cancelPolicy =
                opt.cancellationSummary ||
                (opt.refundable ? 'Airline fee applies' : 'Non-Refundable');
              const changePolicy =
                opt.dateChangeSummary || 'Airline fee + fare diff.';
              const perks = getIncludedPerks(opt);

              const prevTierOpt = tierIndex > 0 ? tiers[tierIndex - 1]?.option : null;
              const hasSameVisiblePolicyAsPrev = Boolean(
                prevTierOpt &&
                  (prevTierOpt.baggageAllowance || prevTierOpt.segments?.[0]?.baggageAllowance) ===
                    (opt.baggageAllowance || opt.segments?.[0]?.baggageAllowance) &&
                  (prevTierOpt.cabinBaggage || prevTierOpt.segments?.[0]?.cabinBaggage) ===
                    (opt.cabinBaggage || opt.segments?.[0]?.cabinBaggage) &&
                  Boolean(prevTierOpt.refundable) === Boolean(opt.refundable) &&
                  (prevTierOpt.cancellationSummary || '') === (opt.cancellationSummary || '') &&
                  (prevTierOpt.dateChangeSummary || '') === (opt.dateChangeSummary || '') &&
                  perks.length === 0,
              );

              return (
                <button
                  key={opt.resultIndex}
                  type="button"
                  onClick={() => setSelectedIdx(opt.resultIndex)}
                  data-testid={`fare-tier-${tier.toLowerCase()}`}
                  className={`text-left rounded-xl border-2 p-3.5 sm:p-4 transition-all flex flex-col justify-between space-y-2.5 ${
                    isSelected
                      ? 'border-brand-700 bg-brand-50/40 shadow-md ring-1 ring-brand-600/20'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="space-y-2.5">
                    {/* Modern Single-Line Tier Tag + Price Delta */}
                    <div className="flex flex-wrap items-center justify-between gap-1.5 min-w-0">
                      <span
                        className={`inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide px-2.5 py-0.5 rounded-full whitespace-nowrap shrink-0 ${getTierBadgeStyle(
                          tier,
                        )}`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${getTierDotStyle(tier)}`} />
                        {getTierDisplayLabel(tier)}
                      </span>
                      <span className="text-[11px] font-semibold text-slate-500 whitespace-nowrap shrink-0">
                        {priceDiffFromLow === 0
                          ? 'Lowest Fare'
                          : `+${formatCurrency(priceDiffFromLow, opt.fare.currency)}`}
                      </span>
                    </div>

                    {/* Fare Name & Price */}
                    <div className="flex items-baseline justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900 text-sm truncate" title={familyName}>
                          {familyName}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                          {(opt.fareClass || opt.fareBasisCode) && (
                            <span className="font-mono text-[10px] text-slate-500">
                              {[opt.fareClass, opt.fareBasisCode].filter(Boolean).join(' · ')}
                            </span>
                          )}
                          <Badge
                            variant={opt.refundable ? 'success' : 'outline'}
                            className={`text-[10px] py-0 px-1.5 ${
                              !opt.refundable ? 'bg-rose-50 text-rose-700 border-rose-200' : ''
                            }`}
                          >
                            {opt.refundable ? 'Refundable' : 'Non-Refundable'}
                          </Badge>
                        </div>
                      </div>
                      <div className="text-lg sm:text-xl font-black text-slate-900 font-mono shrink-0">
                        {formatCurrency(totalPrice, opt.fare.currency)}
                      </div>
                    </div>

                    {/* 4 Core Policy Comparison Rows */}
                    <div className="space-y-1.5 text-xs text-slate-600 pt-2 border-t border-slate-100">
                      <div className="flex items-center gap-2">
                        <Briefcase className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span>
                          Cabin: <strong className="text-slate-800">{cabinBag}</strong>
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <Luggage className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span>
                          Check-in: <strong className="text-slate-800">{checkinBag}</strong>
                        </span>
                      </div>
                      <div className="flex items-start gap-2">
                        <Ban className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                        <span className="leading-snug">
                          Cancel: <strong className="text-slate-800">{cancelPolicy}</strong>
                        </span>
                      </div>
                      <div className="flex items-start gap-2">
                        <CalendarClock className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                        <span className="leading-snug">
                          Date Change: <strong className="text-slate-800">{changePolicy}</strong>
                        </span>
                      </div>
                    </div>

                    {perks.length > 0 ? (
                      <div className="flex flex-wrap gap-1 pt-1">
                        {perks.map((perk, idx) => (
                          <span
                            key={idx}
                            className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200"
                          >
                            <Sparkles className="w-2.5 h-2.5" />
                            {perk}
                          </span>
                        ))}
                      </div>
                    ) : hasSameVisiblePolicyAsPrev ? (
                      <div className="text-[10px] text-slate-500 bg-slate-50 border border-slate-200/80 rounded-md px-2 py-1">
                        Same visible baggage &amp; rules · Different airline fare class (
                        <span className="font-mono font-semibold text-slate-700">
                          {opt.fareClass || opt.fareBasisCode || familyName}
                        </span>
                        )
                      </div>
                    ) : null}
                  </div>

                  {/* Selection Indicator */}
                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] font-bold">
                    <span className={isSelected ? 'text-brand-800' : 'text-slate-500'}>
                      {isSelected ? 'Selected' : 'Select Fare'}
                    </span>
                    {isSelected && <CheckCircle2 className="w-4 h-4 text-brand-700" />}
                  </div>
                </button>
              );
            })}
          </div>

            {showFullRules && (
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 max-h-36 overflow-y-auto text-xs text-slate-600 space-y-2">
                {fareRuleItems.length > 0 ? (
                  fareRuleItems.map((rule, i) => (
                    <div key={i} className="space-y-1">
                      <div className="font-bold text-slate-800">
                        {rule.origin} → {rule.destination} ({rule.airline} · {rule.fareBasisCode || 'Rule'})
                      </div>
                      <div
                        className="whitespace-pre-line text-[11px] leading-relaxed"
                        dangerouslySetInnerHTML={{
                          __html: String(rule.fareRuleDetail || 'Standard airline fare rules apply.')
                            .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, ''),
                        }}
                      />
                    </div>
                  ))
                ) : (
                  <div>
                    Cancellation: {selectedOption.cancellationSummary || 'Per airline rules'} · Date
                    Change: {selectedOption.dateChangeSummary || 'Per airline rules'}
                  </div>
                )}
              </div>
            )}

            {priceChangedAlert && (
              <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-300 text-xs text-amber-900 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>
                    Fare updated:{' '}
                    <span className="line-through">
                      {formatCurrency(priceChangedAlert.oldPrice, currency)}
                    </span>{' '}
                    → <strong>{formatCurrency(priceChangedAlert.newPrice, currency)}</strong>
                  </span>
                </div>
                {!priceChangeAccepted && (
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => setPriceChangeAccepted(true)}
                  >
                    Accept Updated Fare
                  </Button>
                )}
              </div>
            )}

            {error && (
              <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 font-medium flex flex-wrap items-center justify-between gap-2">
                <span>{error}</span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setRetryCount((c) => c + 1)}
                  className="h-7 px-2.5 text-xs border-red-300 text-red-800 hover:bg-red-100 shrink-0"
                >
                  <RefreshCw className="w-3 h-3 mr-1" />
                  Retry FareQuote
                </Button>
              </div>
            )}
        </div>

        {/* Fixed Bottom Summary Bar */}
        <div className="px-4 sm:px-5 py-3 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
          <div className="flex items-baseline gap-3">
            <div>
              <div className="text-[10px] text-slate-500 uppercase font-semibold tracking-wider">
                Selected Total Payable ({selectedTier ? getTierDisplayLabel(selectedTier.tier) : ''})
              </div>
              <div className="text-xl sm:text-2xl font-black text-brand-900 font-mono">
                {formatCurrency(verifiedTotal, currency)}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setShowFullRules((v) => !v)}
              className="text-xs font-semibold text-brand-700 hover:underline inline-flex items-center gap-1 mr-1"
            >
              <FileText className="w-3.5 h-3.5" />
              {showFullRules ? 'Hide Rules' : 'Fare Rules'}
            </button>
            <Button type="button" variant="outline" size="sm" onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={revalidating || Boolean(error) || !quoteData || !priceChangeAccepted}
              onClick={() =>
                onProceed({
                  selectedFlight: selectedOption,
                  returnFlight,
                  quoteData,
                  rulesData,
                  ssrData,
                })
              }
            >
              <span>Continue to Flight Review</span>
              <ArrowRight className="w-4 h-4 ml-1.5" />
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
