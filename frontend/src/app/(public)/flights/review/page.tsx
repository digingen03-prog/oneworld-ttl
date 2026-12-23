'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Plane,
  ArrowRight,
  Clock,
  Luggage,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  ArrowLeft,
  Calendar,
  Users,
  FileText,
  CreditCard,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { AirlineCarrierHeader } from '@/components/flights/airline-logo';
import { FlightSegmentsBreakdown } from '@/components/flights/flight-segments-breakdown';

interface SelectedBookingPackage {
  flight: any;
  returnFlight?: any | null;
  quote: any;
  fareRules: any[];
  searchParams: {
    origin: string;
    destination: string;
    departureDate: string;
    returnDate?: string | null;
    tripType: string;
    adults: number;
    children: number;
    infants: number;
    cabinClass: string;
  };
  verifiedAt: string;
}

export default function FlightReviewPage() {
  const router = useRouter();
  const [bookingPackage, setBookingPackage] = useState<SelectedBookingPackage | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const stored = sessionStorage.getItem('oneworld_booking_review');
      if (stored) {
        try {
          const parsed = JSON.parse(stored);
          setBookingPackage(parsed);
        } catch (e) {
          console.warn('Failed to parse stored booking package', e);
        }
      }
      setLoading(false);
    }
  }, []);

  const formatTime = (isoString?: string) => {
    if (!isoString) return '--:--';
    const date = new Date(isoString);
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
  };

  const formatDate = (isoString?: string) => {
    if (!isoString) return '';
    const date = new Date(isoString);
    return date.toLocaleDateString('en-IN', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  };

  const formatDuration = (minutes: number) => {
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return `${h}h ${m}m`;
  };

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-16 text-center space-y-4">
        <div className="w-10 h-10 border-4 border-brand-700 border-t-transparent rounded-full animate-spin mx-auto"></div>
        <p className="text-sm text-slate-500 font-medium">Loading verified flight review...</p>
      </div>
    );
  }

  if (!bookingPackage) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center space-y-5">
        <div className="w-16 h-16 rounded-full bg-slate-100 flex items-center justify-center mx-auto text-slate-400">
          <Plane className="w-8 h-8" />
        </div>
        <div className="space-y-1">
          <h2 className="text-xl font-bold text-slate-900">No Flight Selected</h2>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            You haven't selected a flight yet, or your previous flight selection session has expired.
          </p>
        </div>
        <Link href="/" className="inline-block pt-2">
          <Button variant="primary" size="sm">
            Search Flights
          </Button>
        </Link>
      </div>
    );
  }

  const { flight, returnFlight, quote, fareRules, searchParams, verifiedAt } = bookingPackage;
  const activeReturnLeg = returnFlight || flight?.returnLeg || null;
  const verifiedFare = quote?.fare || flight?.fare || {};
  const segments = quote?.segments?.length
    ? quote.segments
    : [
        ...(flight?.segments || []),
        ...(Array.isArray(returnFlight?.segments)
          ? returnReturnSegments(returnFlight.segments)
          : []),
      ];
  function returnReturnSegments(segs: any[]) {
    return segs.map((s) => ({ ...s, tripIndicator: 2 }));
  }
  const segment = segments[0] || {};
  const round2 = (v: number) => Math.round((Number(v) || 0) * 100) / 100;
  const totalAmount = quote?.fare?.totalSellingPrice
    ? round2(quote.fare.totalSellingPrice)
    : round2(
        Number(flight?.fare?.totalSellingPrice || 0) +
          Number(returnFlight?.fare?.totalSellingPrice || 0),
      );
  const taxesAndFees = quote?.fare?.taxes !== undefined
    ? round2(quote.fare.taxes)
    : round2(Number(flight?.fare?.taxes || 0) + Number(returnFlight?.fare?.taxes || 0));
  const customerBaseFare = round2(
    Math.max(
      0,
      Number(verifiedFare.customerBaseFare ?? totalAmount - taxesAndFees),
    ),
  );
  const totalPax = searchParams.adults + searchParams.children + searchParams.infants;

  const sanitizeRuleText = (raw: string) =>
    raw
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/\s+/g, ' ')
      .trim();

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Navigation & Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <button
            onClick={() => router.back()}
            className="inline-flex items-center text-xs font-semibold text-brand-700 hover:text-brand-900 mb-2"
          >
            <ArrowLeft className="w-4 h-4 mr-1" />
            Back to Flight Results
          </button>
          <h1 className="text-2xl font-bold text-slate-900">Review Flight Selection</h1>
          <p className="text-xs text-slate-500 mt-1 flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            Live fare confirmed &amp; locked • Verified at{' '}
            {new Date(verifiedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          </p>
        </div>

        <Badge variant="success" className="px-3 py-1 text-xs">
          Fare Verified & Available
        </Badge>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Left Column: Itinerary & Rules */}
        <div className="lg:col-span-2 space-y-6">
          {/* Flight Summary Card */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <AirlineCarrierHeader
                airlineCode={flight.airlineCode}
                airlineName={flight.airlineName}
                flightNumber={flight.flightNumber}
                segments={segments}
                size="lg"
              />

              <div className="flex items-center space-x-2">
                {flight.isLcc && (
                  <Badge variant="outline" className="text-xs bg-slate-100 text-slate-600">
                    LCC Special
                  </Badge>
                )}
                <Badge
                  variant="outline"
                  className={`text-xs ${
                    flight.refundable
                      ? 'border-emerald-200 text-emerald-700 bg-emerald-50'
                      : 'border-amber-200 text-amber-700 bg-amber-50'
                  }`}
                >
                  {flight.refundable ? 'Refundable' : 'Non-Refundable'}
                </Badge>
              </div>
            </div>

            {/* Flight Timing & Airports */}
            <div className="grid grid-cols-1 sm:grid-cols-3 items-center gap-4 py-2">
              {/* Departure */}
              <div>
                <span className="text-2xl font-extrabold text-slate-900">
                  {formatTime(flight.departure.time)}
                </span>
                <div className="text-xs font-bold text-slate-800 mt-0.5">
                  {flight.departure.airport}
                  {flight.departure.terminal ? ` (Terminal ${flight.departure.terminal})` : ''}
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  {flight.departure.airportName || searchParams.origin}
                </p>
                <p className="text-[11px] text-slate-400 mt-1">
                  {formatDate(flight.departure.time)}
                </p>
              </div>

              {/* Duration & Stops */}
              <div className="text-center space-y-1">
                <span className="text-xs text-slate-500 font-medium flex items-center justify-center">
                  <Clock className="w-3.5 h-3.5 mr-1 text-slate-400" />
                  {formatDuration(flight.durationMinutes)}
                </span>
                <div className="relative flex items-center justify-center">
                  <div className="w-full border-t border-slate-300"></div>
                  <Plane className="w-4 h-4 text-brand-700 absolute bg-white px-0.5" />
                </div>
                <span
                  className={`inline-block text-xs font-semibold ${
                    flight.stops === 0 ? 'text-emerald-600' : 'text-amber-600'
                  }`}
                >
                  {flight.stops === 0 ? 'Non-Stop' : `${flight.stops} Stop`}
                </span>
              </div>

              {/* Arrival */}
              <div className="sm:text-right">
                <span className="text-2xl font-extrabold text-slate-900">
                  {formatTime(flight.arrival.time)}
                </span>
                <div className="text-xs font-bold text-slate-800 mt-0.5">
                  {flight.arrival.airport}
                  {flight.arrival.terminal ? ` (Terminal ${flight.arrival.terminal})` : ''}
                </div>
                <p className="text-xs text-slate-500 mt-0.5 sm:ml-auto">
                  {flight.arrival.airportName || searchParams.destination}
                </p>
                <p className="text-[11px] text-slate-400 mt-1">
                  {formatDate(flight.arrival.time)}
                </p>
              </div>
            </div>

            {/* Segment Details (Single, Connecting, or Round-Trip) */}
            {activeReturnLeg && (
              <div className="pt-4 border-t border-dashed border-slate-200 space-y-3">
                <div className="flex items-center justify-between text-xs font-bold text-emerald-700 uppercase tracking-wider">
                  <span>
                    Return Journey · {activeReturnLeg.airlineName} ({activeReturnLeg.flightNumber})
                  </span>
                  {searchParams.returnDate && <span>{searchParams.returnDate}</span>}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 items-center gap-4 py-1">
                  <div>
                    <span className="text-2xl font-extrabold text-slate-900">
                      {formatTime(activeReturnLeg.departure.time)}
                    </span>
                    <div className="text-xs font-bold text-slate-800 mt-0.5">
                      {activeReturnLeg.departure.airport}
                      {activeReturnLeg.departure.terminal
                        ? ` (Terminal ${activeReturnLeg.departure.terminal})`
                        : ''}
                    </div>
                    <p className="text-[11px] text-slate-400 mt-1">
                      {formatDate(activeReturnLeg.departure.time)}
                    </p>
                  </div>
                  <div className="text-center space-y-1">
                    <span className="text-xs text-slate-500 font-medium flex items-center justify-center">
                      <Clock className="w-3.5 h-3.5 mr-1 text-slate-400" />
                      {formatDuration(activeReturnLeg.durationMinutes)}
                    </span>
                    <div className="relative flex items-center justify-center">
                      <div className="w-full border-t border-slate-300"></div>
                      <Plane className="w-4 h-4 text-emerald-700 absolute bg-white px-0.5 rotate-180" />
                    </div>
                    <span
                      className={`inline-block text-xs font-semibold ${
                        activeReturnLeg.stops === 0 ? 'text-emerald-600' : 'text-amber-600'
                      }`}
                    >
                      {activeReturnLeg.stops === 0 ? 'Non-Stop' : `${activeReturnLeg.stops} Stop`}
                    </span>
                  </div>
                  <div className="sm:text-right">
                    <span className="text-2xl font-extrabold text-slate-900">
                      {formatTime(activeReturnLeg.arrival.time)}
                    </span>
                    <div className="text-xs font-bold text-slate-800 mt-0.5">
                      {activeReturnLeg.arrival.airport}
                      {activeReturnLeg.arrival.terminal
                        ? ` (Terminal ${activeReturnLeg.arrival.terminal})`
                        : ''}
                    </div>
                    <p className="text-[11px] text-slate-400 mt-1">
                      {formatDate(activeReturnLeg.arrival.time)}
                    </p>
                  </div>
                </div>
              </div>
            )}

            {segments.length > 0 && (
              <FlightSegmentsBreakdown segments={segments} />
            )}

            {/* Baggage & Inclusions */}
            <div className="bg-slate-50 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-600 border border-slate-100">
              <div className="flex items-center space-x-2">
                <Luggage className="w-4 h-4 text-brand-700" />
                <span className="font-semibold text-slate-800">Check-in Baggage:</span>
                <span>{segment.baggageAllowance || '15 KG per adult'}</span>
              </div>
              <div className="flex items-center space-x-2">
                <Luggage className="w-4 h-4 text-brand-700" />
                <span className="font-semibold text-slate-800">Cabin Baggage:</span>
                <span>{segment.cabinBaggage || '7 KG per passenger'}</span>
              </div>
              <div className="flex items-center space-x-2">
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                <span>Instant Ticket Guaranteed</span>
              </div>
            </div>
          </div>

          {/* Fare Rules & Conditions */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-4">
            <h3 className="text-sm font-bold text-slate-900 flex items-center">
              <FileText className="w-4 h-4 mr-2 text-slate-500" />
              Fare Conditions & Cancellation Policy
            </h3>

            {fareRules && fareRules.length > 0 ? (
              <div className="space-y-3 text-xs text-slate-600">
                {fareRules.map((rule, idx) => (
                  <div key={idx} className="bg-slate-50 rounded-xl p-4 border border-slate-100 space-y-2">
                    <div className="flex justify-between items-center font-semibold text-slate-800">
                      <span>Fare Basis: {rule.fareBasisCode || 'Standard Economy'}</span>
                      <span className="text-[11px] text-slate-400">{rule.airline}</span>
                    </div>
                    {rule.fareRuleDetail ? (
                      <p className="text-slate-600 text-[11px] leading-relaxed line-clamp-4 whitespace-pre-line">
                        {sanitizeRuleText(String(rule.fareRuleDetail))}
                      </p>
                    ) : (
                      <p className="text-[11px] text-slate-500">
                        Changes and cancellations are permitted as per applicable airline tariff regulations.
                      </p>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-500 bg-slate-50 p-4 rounded-xl border border-slate-100">
                Standard airline cancellation and modification policies apply. Changes permitted up to 4 hours prior to departure subject to airline change fees and fare difference.
              </p>
            )}
          </div>
        </div>

        {/* Right Column: Price Summary & Checkout Action */}
        <div className="lg:col-span-1 space-y-6">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-5 sticky top-6">
            <h3 className="text-sm font-bold text-slate-900 flex items-center justify-between border-b border-slate-100 pb-3">
              <span>Price Summary</span>
              <span className="text-xs text-slate-400 font-normal">
                {totalPax} Passenger{totalPax > 1 ? 's' : ''}
              </span>
            </h3>

            <div className="space-y-3 text-xs">
              <div className="flex justify-between text-slate-600">
                <span>Airfare ({totalPax} pax)</span>
                <span className="font-semibold text-slate-800">
                  ₹{customerBaseFare.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Taxes &amp; Surcharges</span>
                <span className="font-semibold text-slate-800">
                  ₹{taxesAndFees.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
              </div>

              {/* Tax Breakup breakdown if available */}
              {verifiedFare.taxBreakup && verifiedFare.taxBreakup.length > 0 && (
                <div className="pt-2 border-t border-dashed border-slate-200 space-y-1 text-[11px] text-slate-400">
                  {verifiedFare.taxBreakup.slice(0, 4).map((tax: any, i: number) => (
                    <div key={i} className="flex justify-between">
                      <span>{tax.key || 'Tax Component'}</span>
                      <span>₹{Number(tax.value).toLocaleString('en-IN')}</span>
                    </div>
                  ))}
                </div>
              )}

              <div className="border-t border-slate-200 pt-3 flex justify-between items-baseline font-bold text-slate-900 text-sm">
                <span>Total Payable</span>
                <span className="text-2xl font-extrabold text-brand-800">
                  ₹{Number(totalAmount).toLocaleString('en-IN')}
                </span>
              </div>
              <p className="text-[10px] text-slate-400 text-right">Includes all mandatory taxes and carrier fees</p>
            </div>

            <div className="pt-3 border-t border-slate-100 space-y-3">
              <Button
                variant="primary"
                size="lg"
                className="w-full font-bold shadow-md hover:shadow-lg"
                onClick={() => {
                  router.push('/flights/passengers');
                }}
              >
                Proceed to Passenger Details
                <ArrowRight className="w-4 h-4 ml-2" />
              </Button>

              <div className="flex items-center justify-center space-x-2 text-[11px] text-slate-400 text-center">
                <CreditCard className="w-3.5 h-3.5 text-slate-400" />
                <span>Wallet or Instant Payment Available</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
