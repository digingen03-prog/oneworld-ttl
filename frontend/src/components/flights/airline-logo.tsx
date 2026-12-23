'use client';

import React, { useEffect, useState } from 'react';
import Image from 'next/image';
import { Plane } from 'lucide-react';
import { cn } from '@/lib/utils';
import { getAirlineLogoUrl, getDistinctCarriers } from '@/lib/airline-logos';

export type AirlineLogoSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';

export interface AirlineLogoProps {
  airlineCode?: string | null;
  airlineName?: string | null;
  size?: AirlineLogoSize;
  className?: string;
}

const SIZE_CLASSES: Record<AirlineLogoSize, { box: string; pad: string; icon: string; sizes: string }> = {
  xs: { box: 'w-5 h-5 rounded', pad: 'p-0.5', icon: 'w-3 h-3', sizes: '20px' },
  sm: { box: 'w-8 h-8 rounded-lg', pad: 'p-1', icon: 'w-4 h-4', sizes: '32px' },
  md: { box: 'w-10 h-10 rounded-lg', pad: 'p-1', icon: 'w-5 h-5', sizes: '40px' },
  lg: { box: 'w-12 h-12 rounded-xl', pad: 'p-1.5', icon: 'w-6 h-6', sizes: '48px' },
  xl: { box: 'w-14 h-14 rounded-xl', pad: 'p-1.5', icon: 'w-7 h-7', sizes: '56px' },
};

/**
 * Displays a verified airline logo resolved strictly by IATA airline code.
 * Preserves aspect ratio using object-contain and falls back to a neutral
 * airplane icon without rendering broken images.
 */
export function AirlineLogo({
  airlineCode,
  airlineName,
  size = 'md',
  className,
}: AirlineLogoProps) {
  const normalizedCode = airlineCode?.trim().toUpperCase() || '';
  const logoUrl = getAirlineLogoUrl(normalizedCode);
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    setHasError(false);
  }, [logoUrl]);

  const sizeConfig = SIZE_CLASSES[size];
  const label = airlineName
    ? `${airlineName}${normalizedCode ? ` (${normalizedCode})` : ''}`
    : normalizedCode || 'Airline';
  const altText = `${label} logo`;

  if (!logoUrl || hasError) {
    return (
      <div
        role="img"
        aria-label={altText}
        title={label}
        className={cn(
          'relative inline-flex items-center justify-center shrink-0 bg-slate-100 border border-slate-200 text-slate-500 overflow-hidden',
          sizeConfig.box,
          className,
        )}
      >
        <Plane className={sizeConfig.icon} aria-hidden="true" />
      </div>
    );
  }

  return (
    <div
      title={label}
      className={cn(
        'relative inline-flex items-center justify-center shrink-0 bg-white border border-slate-200/90 overflow-hidden shadow-xs',
        sizeConfig.box,
        className,
      )}
    >
      <Image
        src={logoUrl}
        alt={altText}
        fill
        unoptimized
        sizes={sizeConfig.sizes}
        className={cn('object-contain', sizeConfig.pad)}
        onError={() => setHasError(true)}
      />
    </div>
  );
}

export interface AirlineCarrierHeaderProps {
  airlineCode?: string | null;
  airlineName?: string | null;
  flightNumber?: string | null;
  segments?: Array<{
    airlineCode?: string | null;
    airlineName?: string | null;
    flightNumber?: string | null;
    craft?: string | null;
  }> | null;
  size?: AirlineLogoSize;
  showCraft?: boolean;
  dark?: boolean;
  className?: string;
}

/**
 * Displays carrier logo(s), airline name(s), and flight number(s).
 * For multi-airline connecting itineraries, displays a logo for each distinct
 * operating carrier rather than misrepresenting the whole itinerary with one logo.
 */
export function AirlineCarrierHeader({
  airlineCode,
  airlineName,
  flightNumber,
  segments,
  size = 'md',
  showCraft = true,
  dark = false,
  className,
}: AirlineCarrierHeaderProps) {
  const carriers = getDistinctCarriers(segments, airlineCode, airlineName);
  const primaryCode = (airlineCode || carriers[0]?.airlineCode || '').trim().toUpperCase();
  const isMultiCarrier = carriers.length > 1;

  const displayName = isMultiCarrier
    ? carriers.map((c) => c.airlineName || c.airlineCode).join(' + ')
    : airlineName || carriers[0]?.airlineName || primaryCode || 'Airline';

  const segmentFlightNumbers =
    Array.isArray(segments) && segments.length > 1
      ? segments
          .map((s) => s.flightNumber)
          .filter(Boolean)
          .join(' · ')
      : flightNumber || segments?.[0]?.flightNumber || '';

  const craft = !isMultiCarrier && showCraft ? segments?.[0]?.craft : undefined;

  return (
    <div className={cn('flex items-center gap-3 min-w-0', className)}>
      <div className="flex items-center -space-x-1.5 shrink-0">
        {(isMultiCarrier ? carriers.slice(0, 3) : [{ airlineCode: primaryCode, airlineName: displayName }]).map(
          (carrier, idx) => (
            <AirlineLogo
              key={`${carrier.airlineCode || 'carrier'}-${idx}`}
              airlineCode={carrier.airlineCode}
              airlineName={carrier.airlineName}
              size={size}
              className={isMultiCarrier && idx > 0 ? 'ring-2 ring-white' : undefined}
            />
          ),
        )}
      </div>

      <div className="min-w-0">
        <div className="flex items-center gap-1.5 flex-wrap">
          <h4
            className={cn(
              'text-sm font-bold truncate',
              dark ? 'text-white' : 'text-slate-900',
            )}
          >
            {displayName}
          </h4>
          {primaryCode && !isMultiCarrier && (
            <span
              className={cn(
                'text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded',
                dark
                  ? 'bg-slate-800 text-slate-300 border border-slate-700'
                  : 'bg-slate-100 text-slate-600',
              )}
            >
              {primaryCode}
            </span>
          )}
          {isMultiCarrier && (
            <span
              className={cn(
                'text-[10px] font-semibold px-1.5 py-0.5 rounded',
                dark
                  ? 'bg-indigo-500/20 text-indigo-200 border border-indigo-400/30'
                  : 'bg-indigo-50 text-indigo-700 border border-indigo-200/80',
              )}
            >
              {carriers.length} Airlines
            </span>
          )}
        </div>
        {(segmentFlightNumbers || craft) && (
          <p className={cn('text-xs truncate', dark ? 'text-slate-400' : 'text-slate-500')}>
            {segmentFlightNumbers}
            {segmentFlightNumbers && craft ? ' · ' : ''}
            {craft}
          </p>
        )}
      </div>
    </div>
  );
}
