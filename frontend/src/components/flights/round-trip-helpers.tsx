'use client';

import React from 'react';
import { ArrowRight, CheckCircle2, Clock, Plane } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { AirlineLogo } from './airline-logo';
import { formatCurrency } from '@/lib/utils';

export function formatPassengerLabel(adults = 1, children = 0, infants = 0): string {
  const parts: string[] = [`${adults} Adult${adults > 1 ? 's' : ''}`];
  if (children > 0) {
    parts.push(`${children} Child${children > 1 ? 'ren' : ''}`);
  }
  if (infants > 0) {
    parts.push(`${infants} Infant${infants > 1 ? 's' : ''}`);
  }
  return parts.join(', ');
}

function formatLegTime(iso?: string): string {
  if (!iso) return '--:--';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso).slice(11, 16) || '--:--';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
}

function formatDurationMinutes(minutes = 0): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${h}h ${m}m`;
}

export function CombinedReturnLegPreview({
  returnLeg,
  returnDate,
}: {
  returnLeg: {
    airlineCode: string;
    airlineName: string;
    flightNumber: string;
    departure: { airport: string; terminal?: string; time: string };
    arrival: { airport: string; terminal?: string; time: string };
    durationMinutes: number;
    stops: number;
  };
  returnDate?: string | null;
}) {
  return (
    <div className="pt-3 border-t border-dashed border-slate-200 space-y-2">
      <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500">
        <span className="uppercase tracking-wider text-brand-700 flex items-center gap-1.5">
          <AirlineLogo
            airlineCode={returnLeg.airlineCode}
            airlineName={returnLeg.airlineName}
            size="xs"
          />
          <span>
            Return · {returnLeg.airlineName} ({returnLeg.flightNumber})
          </span>
        </span>
        {returnDate && <span>{returnDate}</span>}
      </div>

      <div className="grid grid-cols-3 items-center gap-3 text-xs">
        <div>
          <span className="text-lg font-bold text-slate-900">
            {formatLegTime(returnLeg.departure.time)}
          </span>
          <div className="font-semibold text-slate-700">
            {returnLeg.departure.airport}
            {returnLeg.departure.terminal ? ` (T${returnLeg.departure.terminal})` : ''}
          </div>
        </div>

        <div className="text-center space-y-0.5">
          <span className="text-[11px] text-slate-500 flex items-center justify-center">
            <Clock className="w-3 h-3 mr-1 text-slate-400" />
            {formatDurationMinutes(returnLeg.durationMinutes)}
          </span>
          <div className="border-t border-slate-300" />
          <span
            className={`text-[10px] font-semibold ${
              returnLeg.stops === 0 ? 'text-emerald-600' : 'text-amber-600'
            }`}
          >
            {returnLeg.stops === 0 ? 'Non-Stop' : `${returnLeg.stops} Stop`}
          </span>
        </div>

        <div className="text-right">
          <span className="text-lg font-bold text-slate-900">
            {formatLegTime(returnLeg.arrival.time)}
          </span>
          <div className="font-semibold text-slate-700">
            {returnLeg.arrival.airport}
            {returnLeg.arrival.terminal ? ` (T${returnLeg.arrival.terminal})` : ''}
          </div>
        </div>
      </div>
    </div>
  );
}

interface RoundTripSelectionBarProps {
  outbound: any | null;
  returnFlight: any | null;
  origin: string;
  destination: string;
  departureDate: string;
  returnDate?: string | null;
  passengerLabel: string;
  actionLabel: string;
  isSubmitting?: boolean;
  disabled?: boolean;
  onProceed: () => void;
  accentClass?: string;
}

export function RoundTripSelectionBar({
  outbound,
  returnFlight,
  origin,
  destination,
  departureDate,
  returnDate,
  passengerLabel,
  actionLabel,
  isSubmitting = false,
  disabled = false,
  onProceed,
  accentClass,
}: RoundTripSelectionBarProps) {
  const combinedTotal =
    (Number(outbound?.fare?.totalSellingPrice || 0) || 0) +
    (Number(returnFlight?.fare?.totalSellingPrice || 0) || 0);
  const currency =
    outbound?.fare?.currency || returnFlight?.fare?.currency || 'INR';
  const bothSelected = Boolean(outbound && returnFlight);

  return (
    <div className="sticky bottom-3 z-30 bg-slate-900 text-white rounded-2xl border border-slate-700 shadow-2xl p-4 sm:p-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1">
          {/* Outbound summary */}
          <div className="bg-slate-800/80 border border-slate-700 rounded-xl p-3 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold flex items-center gap-1.5">
                <Plane className="w-3 h-3 text-sky-400" />
                <span>
                  Outbound · {origin} <ArrowRight className="inline w-2.5 h-2.5" /> {destination} ({departureDate})
                </span>
              </div>
              {outbound ? (
                <div className="flex items-center gap-2 mt-1">
                  <AirlineLogo
                    airlineCode={outbound.airlineCode}
                    airlineName={outbound.airlineName}
                    size="xs"
                  />
                  <div className="text-xs font-bold truncate">
                    {outbound.airlineName} ({outbound.flightNumber}) ·{' '}
                    <span className="font-mono">
                      {formatLegTime(outbound.departure?.time)}–{formatLegTime(outbound.arrival?.time)}
                    </span>
                  </div>
                </div>
              ) : (
                <div className="text-xs text-amber-300 mt-1">
                  Select an outbound flight
                </div>
              )}
            </div>
            {outbound && (
              <div className="text-right shrink-0">
                <div className="text-xs font-extrabold font-mono text-emerald-400">
                  {formatCurrency(outbound.fare.totalSellingPrice, currency)}
                </div>
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 ml-auto mt-0.5" />
              </div>
            )}
          </div>

          {/* Return summary */}
          <div className="bg-slate-800/80 border border-slate-700 rounded-xl p-3 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold flex items-center gap-1.5">
                <Plane className="w-3 h-3 text-emerald-400 rotate-180" />
                <span>
                  Return · {destination} <ArrowRight className="inline w-2.5 h-2.5" /> {origin} ({returnDate || 'Return'})
                </span>
              </div>
              {returnFlight ? (
                <div className="flex items-center gap-2 mt-1">
                  <AirlineLogo
                    airlineCode={returnFlight.airlineCode}
                    airlineName={returnFlight.airlineName}
                    size="xs"
                  />
                  <div className="text-xs font-bold truncate">
                    {returnFlight.airlineName} ({returnFlight.flightNumber}) ·{' '}
                    <span className="font-mono">
                      {formatLegTime(returnFlight.departure?.time)}–{formatLegTime(returnFlight.arrival?.time)}
                    </span>
                  </div>
                </div>
              ) : (
                <div className="text-xs text-amber-300 mt-1">
                  Select a return flight
                </div>
              )}
            </div>
            {returnFlight && (
              <div className="text-right shrink-0">
                <div className="text-xs font-extrabold font-mono text-emerald-400">
                  {formatCurrency(returnFlight.fare.totalSellingPrice, currency)}
                </div>
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 ml-auto mt-0.5" />
              </div>
            )}
          </div>
        </div>

        {/* Combined Fare + CTA */}
        <div className="flex items-center justify-between lg:justify-end gap-4 pt-2 lg:pt-0 border-t lg:border-t-0 border-slate-700 shrink-0">
          <div className="text-left lg:text-right">
            <div className="flex items-center gap-1.5 lg:justify-end">
              <Badge className="bg-slate-800 text-slate-300 border-slate-600 text-[10px]">
                {passengerLabel}
              </Badge>
            </div>
            <div className="text-2xl font-black font-mono text-emerald-400 mt-0.5">
              {bothSelected ? formatCurrency(combinedTotal, currency) : '—'}
            </div>
            <div className="text-[10px] text-slate-400">
              Combined Round-Trip Total (All Passengers)
            </div>
          </div>

          <Button
            size="sm"
            variant="primary"
            isLoading={isSubmitting}
            disabled={disabled || !bothSelected || isSubmitting}
            onClick={onProceed}
            className={accentClass || 'bg-emerald-500 hover:bg-emerald-600 text-slate-950 font-bold px-5 h-10'}
          >
            {actionLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}

interface SplitRoundTripResultsProps {
  outboundFlights: any[];
  returnFlights: any[];
  selectedOutbound: any | null;
  selectedReturn: any | null;
  onSelectOutbound: (flight: any) => void;
  onSelectReturn: (flight: any) => void;
  onOpenFareRules: (flight: any) => void;
  onProceed: () => void;
  origin: string;
  destination: string;
  departureDate: string;
  returnDate?: string | null;
  passengerLabel: string;
  actionLabel: string;
  providerMessage?: string;
  accentClass?: string;
}

export function SplitRoundTripResults({
  outboundFlights,
  returnFlights,
  selectedOutbound,
  selectedReturn,
  onSelectOutbound,
  onSelectReturn,
  onOpenFareRules,
  onProceed,
  origin,
  destination,
  departureDate,
  returnDate,
  passengerLabel,
  actionLabel,
  providerMessage,
  accentClass,
}: SplitRoundTripResultsProps) {
  if (outboundFlights.length === 0 && returnFlights.length === 0) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-slate-500">
        <Plane className="w-12 h-12 mx-auto text-slate-300 mb-3" />
        <h3 className="text-base font-bold text-slate-800">No Round-Trip Flights Found</h3>
        <p className="text-xs text-slate-500 mt-1">
          {providerMessage || 'No flights matched your search or filter criteria.'}
        </p>
      </div>
    );
  }

  const renderLegColumn = (
    title: string,
    route: string,
    date: string,
    flights: any[],
    selected: any | null,
    onSelect: (f: any) => void,
    isReturn: boolean,
  ) => (
    <div className="space-y-3">
      <div
        className={`${
          isReturn ? 'bg-emerald-950' : 'bg-slate-900'
        } text-white px-4 py-2.5 rounded-xl flex items-center justify-between text-xs`}
      >
        <span className="font-bold">
          {title}: {route} ({date})
        </span>
        <Badge
          className={
            isReturn
              ? 'bg-emerald-900 text-emerald-100 border-emerald-700'
              : 'bg-slate-800 text-slate-200 border-slate-700'
          }
        >
          {flights.length}
        </Badge>
      </div>

      {flights.length === 0 ? (
        <div className="bg-white rounded-xl border border-amber-200 p-6 text-center text-xs text-amber-800">
          No {isReturn ? 'return' : 'outbound'} flights available for {route} on {date}.
        </div>
      ) : (
        flights.map((flight) => {
          const isPicked = selected?.resultIndex === flight.resultIndex;
          return (
            <div
              key={flight.resultIndex}
              onClick={() => onSelect(flight)}
              className={`cursor-pointer bg-white rounded-2xl border p-4 space-y-3 transition-all ${
                isPicked
                  ? isReturn
                    ? 'border-emerald-600 ring-2 ring-emerald-100 shadow-md'
                    : 'border-brand-700 ring-2 ring-brand-100 shadow-md'
                  : 'border-slate-200 hover:border-slate-400'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <AirlineLogo
                    airlineCode={flight.airlineCode}
                    airlineName={flight.airlineName}
                    size="sm"
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 truncate">
                      {flight.airlineName}
                    </div>
                    <div className="text-[11px] text-slate-500">{flight.flightNumber}</div>
                  </div>
                </div>
                <Badge
                  className={
                    isPicked
                      ? isReturn
                        ? 'bg-emerald-700 text-white text-[10px]'
                        : 'bg-brand-700 text-white text-[10px]'
                      : 'bg-slate-100 text-slate-700 text-[10px]'
                  }
                >
                  {isPicked
                    ? isReturn
                      ? 'Selected Return'
                      : 'Selected Outbound'
                    : flight.refundable
                      ? 'Refundable'
                      : 'Non-Refundable'}
                </Badge>
              </div>

              <div className="flex items-center justify-between text-xs">
                <div>
                  <div className="text-lg font-black text-slate-900">
                    {formatLegTime(flight.departure?.time)}
                  </div>
                  <div className="font-bold text-slate-600">{flight.departure?.airport}</div>
                </div>
                <div className="text-center text-[11px] text-slate-400">
                  <div>{formatDurationMinutes(flight.durationMinutes)}</div>
                  <div>{flight.stops === 0 ? 'Non-Stop' : `${flight.stops} Stop`}</div>
                </div>
                <div className="text-right">
                  <div className="text-lg font-black text-slate-900">
                    {formatLegTime(flight.arrival?.time)}
                  </div>
                  <div className="font-bold text-slate-600">{flight.arrival?.airport}</div>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenFareRules(flight);
                  }}
                  className="text-[11px] text-brand-600 hover:underline font-semibold"
                >
                  Fare Rules
                </button>
                <div className="flex items-center gap-2">
                  <span className="text-base font-black text-slate-900 font-mono">
                    {formatCurrency(
                      flight.fare?.totalSellingPrice || 0,
                      flight.fare?.currency || 'INR',
                    )}
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant={isPicked ? 'primary' : 'outline'}
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelect(flight);
                    }}
                    className="h-7 text-xs px-3"
                  >
                    {isPicked ? 'Selected' : 'Select'}
                  </Button>
                </div>
              </div>
            </div>
          );
        })
      )}
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 items-start">
        {renderLegColumn(
          'Outbound',
          `${origin} → ${destination}`,
          departureDate,
          outboundFlights,
          selectedOutbound,
          onSelectOutbound,
          false,
        )}
        {renderLegColumn(
          'Return',
          `${destination} → ${origin}`,
          returnDate || '',
          returnFlights,
          selectedReturn,
          onSelectReturn,
          true,
        )}
      </div>

      <RoundTripSelectionBar
        outbound={selectedOutbound}
        returnFlight={selectedReturn}
        origin={origin}
        destination={destination}
        departureDate={departureDate}
        returnDate={returnDate}
        passengerLabel={passengerLabel}
        actionLabel={actionLabel}
        onProceed={onProceed}
        accentClass={accentClass}
      />
    </div>
  );
}
