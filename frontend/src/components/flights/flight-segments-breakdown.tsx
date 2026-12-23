'use client';

import React from 'react';
import { ArrowRight, Clock, Luggage, Briefcase, Plane, ArrowRightLeft } from 'lucide-react';
import { AirlineLogo } from './airline-logo';
import { cn } from '@/lib/utils';

export interface FlightSegmentItem {
  tripIndicator?: number | null;
  airlineCode?: string | null;
  airlineName?: string | null;
  flightNumber?: string | null;
  craft?: string | null;
  originAirport?: string | null;
  originAirportName?: string | null;
  originCityName?: string | null;
  originTerminal?: string | null;
  destinationAirport?: string | null;
  destinationAirportName?: string | null;
  destinationCityName?: string | null;
  destinationTerminal?: string | null;
  departureTime?: string | null;
  arrivalTime?: string | null;
  durationMinutes?: number | null;
  groundTime?: number | null;
  cabinClass?: string | null;
  baggageAllowance?: string | null;
  cabinBaggage?: string | null;
}

interface FlightSegmentsBreakdownProps {
  segments?: FlightSegmentItem[] | null;
  compact?: boolean;
  detailed?: boolean;
  className?: string;
}

function formatSegmentTime(isoString?: string | null): string {
  if (!isoString) return '--:--';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return String(isoString);
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
}

function formatSegmentDate(isoString?: string | null): string {
  if (!isoString) return '';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
}

function formatDurationMinutes(minutes?: number | null): string | null {
  if (!minutes || minutes <= 0) return null;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

function formatTerminalBadge(terminal?: string | null): string {
  const cleaned = terminal?.trim();
  if (!cleaned) return '';
  return `Terminal ${cleaned.replace(/^t/i, '')}`;
}

function computeLayoverMinutes(prev: FlightSegmentItem, next: FlightSegmentItem): number {
  if (next.groundTime && next.groundTime > 0) return next.groundTime;
  if (prev.arrivalTime && next.departureTime) {
    const arr = new Date(prev.arrivalTime).getTime();
    const dep = new Date(next.departureTime).getTime();
    if (!Number.isNaN(arr) && !Number.isNaN(dep) && dep > arr) {
      return Math.round((dep - arr) / 60000);
    }
  }
  return 0;
}

/**
 * Renders complete chronological flight segments with airline logos, terminals,
 * baggage allowances, and explicit connection/layover banners between stops.
 */
export function FlightSegmentsBreakdown({
  segments,
  compact = false,
  detailed = false,
  className,
}: FlightSegmentsBreakdownProps) {
  if (!Array.isArray(segments) || segments.length === 0) {
    return null;
  }

  const hasOutbound = segments.some((s) => Number(s.tripIndicator || 1) === 1);
  const hasReturn = segments.some((s) => Number(s.tripIndicator) === 2);
  const isMixedRoundTrip = hasOutbound && hasReturn;

  if (detailed) {
    return (
      <div className={cn('space-y-4', className)}>
        {segments.map((seg, idx) => {
          const tripInd = Number(seg.tripIndicator || 1);
          const prevSeg = idx > 0 ? segments[idx - 1] : null;
          const prevTripInd = prevSeg ? Number(prevSeg.tripIndicator || 1) : null;
          const showLegHeader = isMixedRoundTrip && (idx === 0 || tripInd !== prevTripInd);
          const isConnection = Boolean(prevSeg && prevTripInd === tripInd);
          const layoverMins = isConnection && prevSeg ? computeLayoverMinutes(prevSeg, seg) : 0;
          const duration = formatDurationMinutes(seg.durationMinutes);
          const terminalChanged =
            isConnection &&
            prevSeg?.destinationTerminal &&
            seg.originTerminal &&
            prevSeg.destinationTerminal !== seg.originTerminal;

          return (
            <React.Fragment key={`${seg.flightNumber || 'seg'}-${tripInd}-${idx}`}>
              {showLegHeader && (
                <div className="flex items-center gap-2 pt-2 first:pt-0">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-brand-900 text-white text-[11px] font-bold uppercase tracking-wider">
                    <Plane className="w-3.5 h-3.5" />
                    {tripInd === 2 ? 'Return Journey' : 'Outbound Journey'}
                  </span>
                </div>
              )}

              {isConnection && prevSeg && (
                <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-xl bg-amber-50 border border-amber-200/80 text-xs text-amber-900">
                  <div className="flex items-center gap-2 font-semibold">
                    <ArrowRightLeft className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>
                      Layover at {prevSeg.destinationCityName || prevSeg.destinationAirport} (
                      {prevSeg.destinationAirport})
                    </span>
                    {layoverMins > 0 && (
                      <span className="font-mono bg-amber-100 px-2 py-0.5 rounded text-amber-950">
                        {formatDurationMinutes(layoverMins)}
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-amber-800">
                    Change of aircraft
                    {terminalChanged
                      ? ` · Terminal change (${formatTerminalBadge(prevSeg.destinationTerminal)} → ${formatTerminalBadge(seg.originTerminal)})`
                      : ''}
                  </div>
                </div>
              )}

              <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                  <div className="flex items-center gap-3 min-w-0">
                    <AirlineLogo
                      airlineCode={seg.airlineCode}
                      airlineName={seg.airlineName}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900 text-sm flex items-center gap-2 flex-wrap">
                        <span>{seg.airlineName || seg.airlineCode || 'Airline'}</span>
                        <span className="font-mono text-xs text-slate-500 bg-slate-100 px-2 py-0.5 rounded">
                          {seg.flightNumber || 'Flight'}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {seg.craft ? `Aircraft: ${seg.craft}` : 'Scheduled Commercial Flight'}
                        {seg.cabinClass ? ` · Cabin ${seg.cabinClass}` : ''}
                      </div>
                    </div>
                  </div>
                  {(seg.cabinBaggage || seg.baggageAllowance) && (
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600">
                      {seg.cabinBaggage && (
                        <span className="inline-flex items-center gap-1 bg-slate-50 border border-slate-200 px-2 py-1 rounded-md">
                          <Briefcase className="w-3 h-3 text-brand-700" />
                          Cabin: <strong className="text-slate-800">{seg.cabinBaggage}</strong>
                        </span>
                      )}
                      {seg.baggageAllowance && (
                        <span className="inline-flex items-center gap-1 bg-slate-50 border border-slate-200 px-2 py-1 rounded-md">
                          <Luggage className="w-3 h-3 text-brand-700" />
                          Check-in: <strong className="text-slate-800">{seg.baggageAllowance}</strong>
                        </span>
                      )}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-11 gap-4 items-center">
                  <div className="sm:col-span-4 space-y-0.5">
                    <div className="text-xl font-black text-slate-900 font-mono">
                      {formatSegmentTime(seg.departureTime)}
                    </div>
                    <div className="text-xs font-bold text-slate-800">
                      {seg.originCityName ? `${seg.originCityName} (${seg.originAirport})` : seg.originAirport || '---'}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {formatSegmentDate(seg.departureTime)}
                      {seg.originTerminal ? ` · ${formatTerminalBadge(seg.originTerminal)}` : ''}
                    </div>
                    {seg.originAirportName && (
                      <div className="text-[11px] text-slate-400 truncate">{seg.originAirportName}</div>
                    )}
                  </div>

                  <div className="sm:col-span-3 flex flex-col items-center justify-center text-center">
                    <div className="text-xs font-semibold text-slate-600 flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5 text-slate-400" />
                      <span>{duration || 'Direct leg'}</span>
                    </div>
                    <div className="w-full flex items-center gap-1.5 my-1.5">
                      <span className="w-2 h-2 rounded-full border-2 border-brand-700 bg-white shrink-0" />
                      <span className="h-[2px] flex-1 bg-slate-200" />
                      <Plane className="w-3.5 h-3.5 text-brand-700 shrink-0" />
                      <span className="h-[2px] flex-1 bg-slate-200" />
                      <span className="w-2 h-2 rounded-full bg-brand-700 shrink-0" />
                    </div>
                    <div className="text-[10px] uppercase tracking-wider font-semibold text-slate-400">
                      Segment {idx + 1}
                    </div>
                  </div>

                  <div className="sm:col-span-4 sm:text-right space-y-0.5">
                    <div className="text-xl font-black text-slate-900 font-mono">
                      {formatSegmentTime(seg.arrivalTime)}
                    </div>
                    <div className="text-xs font-bold text-slate-800">
                      {seg.destinationCityName
                        ? `${seg.destinationCityName} (${seg.destinationAirport})`
                        : seg.destinationAirport || '---'}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {formatSegmentDate(seg.arrivalTime)}
                      {seg.destinationTerminal ? ` · ${formatTerminalBadge(seg.destinationTerminal)}` : ''}
                    </div>
                    {seg.destinationAirportName && (
                      <div className="text-[11px] text-slate-400 truncate">{seg.destinationAirportName}</div>
                    )}
                  </div>
                </div>
              </div>
            </React.Fragment>
          );
        })}
      </div>
    );
  }

  // Compact / default summary breakdown (used in search cards, tables, modals)
  return (
    <div
      className={cn(
        'rounded-xl border border-slate-200/80 bg-slate-50/70 divide-y divide-slate-200/70',
        className,
      )}
    >
      {segments.map((seg, idx) => {
        const duration = formatDurationMinutes(seg.durationMinutes);
        const tripInd = Number(seg.tripIndicator || 1);
        const prevSeg = idx > 0 ? segments[idx - 1] : null;
        const prevTripInd = prevSeg ? Number(prevSeg.tripIndicator || 1) : null;
        const showLegHeader = isMixedRoundTrip && (idx === 0 || tripInd !== prevTripInd);
        const isConnection = Boolean(prevSeg && prevTripInd === tripInd);
        const layoverMins = isConnection && prevSeg ? computeLayoverMinutes(prevSeg, seg) : 0;

        return (
          <React.Fragment key={`${seg.flightNumber || 'seg'}-${tripInd}-${idx}`}>
            {showLegHeader && (
              <div className="px-3 py-1.5 bg-slate-100/80 text-[10px] font-bold uppercase tracking-wider text-slate-600">
                {tripInd === 2 ? 'Return Journey' : 'Outbound Journey'}
              </div>
            )}
            {isConnection && prevSeg && layoverMins > 0 && (
              <div className="px-3 py-1 bg-amber-50/90 text-[10px] font-semibold text-amber-800 flex items-center gap-1.5">
                <Clock className="w-3 h-3 text-amber-600 shrink-0" />
                <span>
                  {formatDurationMinutes(layoverMins)} layover at {prevSeg.destinationAirport}
                </span>
              </div>
            )}
            <div
              className={cn(
                'flex flex-col sm:flex-row sm:items-center justify-between gap-2',
                compact ? 'px-3 py-2 text-[11px]' : 'px-4 py-3 text-xs',
              )}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <AirlineLogo
                  airlineCode={seg.airlineCode}
                  airlineName={seg.airlineName}
                  size={compact ? 'xs' : 'sm'}
                />
                <div className="min-w-0">
                  <div className="font-semibold text-slate-800 truncate flex items-center gap-1.5">
                    <span>{seg.airlineName || seg.airlineCode || 'Airline'}</span>
                    {seg.airlineCode && (
                      <span className="text-[10px] font-mono text-slate-500">
                        ({seg.airlineCode})
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-500 truncate">
                    {seg.flightNumber || 'Flight'}
                    {seg.craft ? ` · ${seg.craft}` : ''}
                  </div>
                </div>
              </div>

              <div className="flex items-center flex-wrap gap-2 text-slate-600 sm:justify-end">
                <span className="font-semibold text-slate-800">
                  {seg.originAirport || '---'}
                  {seg.originTerminal ? ` (${seg.originTerminal})` : ''}{' '}
                  <span className="font-mono font-normal text-slate-500">
                    {formatSegmentTime(seg.departureTime)}
                  </span>
                </span>
                <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span className="font-semibold text-slate-800">
                  {seg.destinationAirport || '---'}
                  {seg.destinationTerminal ? ` (${seg.destinationTerminal})` : ''}{' '}
                  <span className="font-mono font-normal text-slate-500">
                    {formatSegmentTime(seg.arrivalTime)}
                  </span>
                </span>
                {duration && (
                  <span className="inline-flex items-center gap-1 text-[10px] text-slate-500 bg-white border border-slate-200 px-1.5 py-0.5 rounded">
                    <Clock className="w-3 h-3" />
                    {duration}
                  </span>
                )}
              </div>
            </div>
          </React.Fragment>
        );
      })}
    </div>
  );
}
