'use client';

import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import Link from 'next/link';
import { useSearchParams, useRouter } from 'next/navigation';
import {
  Plane,
  ArrowRight,
  Filter,
  Search,
  Clock,
  Luggage,
  ShieldCheck,
  AlertCircle,
  RefreshCw,
  SlidersHorizontal,
  TrendingUp,
  X,
  CheckCircle2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { apiClient } from '@/lib/api-client';
import { formatCurrency } from '@/lib/utils';
import { TripType, CabinClass } from '@/types';
import { FlightSearchForm } from '@/features/flights/flight-search-form';
import { InlineBookingModal } from '@/features/flights/inline-booking-modal';
import { FareOptionsModal } from '@/components/flights/fare-options-modal';
import { AirlineLogo, AirlineCarrierHeader } from '@/components/flights/airline-logo';
import { FlightSegmentsBreakdown } from '@/components/flights/flight-segments-breakdown';
import {
  CombinedReturnLegPreview,
  RoundTripSelectionBar,
  formatPassengerLabel,
} from '@/components/flights/round-trip-helpers';

interface FlightItinerary {
  resultIndex: string;
  traceId: string;
  tripIndicator?: 1 | 2;
  isCombinedRoundTrip?: boolean;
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
  fareOptionCount?: number;
  departure: {
    airport: string;
    airportName?: string;
    terminal?: string;
    time: string;
  };
  arrival: {
    airport: string;
    airportName?: string;
    terminal?: string;
    time: string;
  };
  durationMinutes: number;
  stops: number;
  returnLeg?: {
    airlineCode: string;
    airlineName: string;
    flightNumber: string;
    departure: {
      airport: string;
      airportName?: string;
      terminal?: string;
      time: string;
    };
    arrival: {
      airport: string;
      airportName?: string;
      terminal?: string;
      time: string;
    };
    durationMinutes: number;
    stops: number;
    segments: any[];
  };
  fare: {
    providerBase: number;
    taxes: number;
    markup: number;
    totalSellingPrice: number;
    currency: string;
  };
  segments: any[];
}

interface FlightSearchResult {
  traceId: string;
  resultsCount: number;
  returnResultsCount?: number;
  isCombinedRoundTrip?: boolean;
  providerMessage?: string;
  origin: string;
  destination: string;
  departureDate: string;
  returnDate?: string | null;
  tripType: TripType;
  itineraries: FlightItinerary[];
  returnItineraries?: FlightItinerary[];
}

interface PriceChangeState {
  oldPrice: number;
  newPrice: number;
  difference: number;
  flight: FlightItinerary;
  returnFlight?: FlightItinerary | null;
  quoteData: any;
  rulesData: any;
}

export default function FlightResultsPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const origin = (searchParams.get('origin') || '').trim().toUpperCase();
  const destination = (searchParams.get('destination') || '').trim().toUpperCase();
  const departureDate = searchParams.get('departureDate') || '';
  const returnDate = searchParams.get('returnDate') || null;
  const tripTypeParam = (searchParams.get('tripType') as TripType) || TripType.ONE_WAY;
  const adultsParam = parseInt(searchParams.get('adults') || '1', 10);
  const childrenParam = parseInt(searchParams.get('children') || '0', 10);
  const infantsParam = parseInt(searchParams.get('infants') || '0', 10);
  const cabinClassParam = (searchParams.get('cabinClass') as CabinClass) || CabinClass.ECONOMY;
  const adminContextParam = searchParams.get('adminContext') || '';
  const accountIdParam = searchParams.get('accountId') || '';
  const waiveMarkupParam = adminContextParam === 'ADMIN_DIRECT';

  const hasSearch = Boolean(origin && destination && departureDate);

  // API State
  const [loading, setLoading] = useState<boolean>(hasSearch);
  const [error, setError] = useState<string | null>(null);
  const [flightData, setFlightData] = useState<FlightSearchResult | null>(null);
  const [showModifySearch, setShowModifySearch] = useState<boolean>(false);

  // Flight Selection & Fare Quote State
  const [selectingIndex, setSelectingIndex] = useState<string | null>(null);
  const [selectionError, setSelectionError] = useState<string | null>(null);
  const [priceChangeData, setPriceChangeData] = useState<PriceChangeState | null>(null);
  const [bookingFlight, setBookingFlight] = useState<FlightItinerary | null>(null);
  const [bookingReturnFlight, setBookingReturnFlight] = useState<FlightItinerary | null>(null);
  const [fareOptionsModalState, setFareOptionsModalState] = useState<{
    options: FlightItinerary[];
    returnFlight: FlightItinerary | null;
  } | null>(null);
  const [selectedOutbound, setSelectedOutbound] = useState<FlightItinerary | null>(null);
  const [selectedReturn, setSelectedReturn] = useState<FlightItinerary | null>(null);

  // Filter States
  const [stopFilter, setStopFilter] = useState<{
    direct: boolean;
    oneStop: boolean;
    multiStop: boolean;
  }>({
    direct: true,
    oneStop: true,
    multiStop: true,
  });

  const [selectedAirlines, setSelectedAirlines] = useState<string[]>([]);
  const [maxPrice, setMaxPrice] = useState<number | null>(null);
  const [sortBy, setSortBy] = useState<'cheapest' | 'fastest' | 'earliest'>('cheapest');

  // Active AbortController ref so unmount/superseded searches cancel cleanly
  const activeControllerRef = useRef<AbortController | null>(null);

  // Fetch scheduled flights
  const fetchFlights = useCallback(
    async (_isManualRetry = false) => {
      const normOrigin = origin.trim().toUpperCase();
      const normDest = destination.trim().toUpperCase();

      if (!hasSearch) {
        setLoading(false);
        return;
      }

      // Frontend pre-flight validation before API invocation
      if (!normOrigin) {
        setError('Origin airport is required.');
        setLoading(false);
        return;
      }

      if (!normDest) {
        setError('Destination airport is required.');
        setLoading(false);
        return;
      }

      if (normOrigin === normDest) {
        setError('Origin and destination airport cannot be the same.');
        setLoading(false);
        return;
      }

      if (normOrigin.length !== 3 || normDest.length !== 3) {
        setError('Origin and destination must be 3-letter IATA airport codes.');
        setLoading(false);
        return;
      }

      // Abort any previous in-flight search cleanly before issuing the new request
      if (activeControllerRef.current) {
        activeControllerRef.current.abort();
        activeControllerRef.current = null;
      }

      const controller = new AbortController();
      activeControllerRef.current = controller;

      setLoading(true);
      setError(null);
      setSelectionError(null);

      try {
        const payload = {
          tripType: tripTypeParam,
          origin: normOrigin,
          destination: normDest,
          departureDate,
          returnDate: tripTypeParam === TripType.ROUND_TRIP && returnDate ? returnDate : undefined,
          adults: isNaN(adultsParam) || adultsParam < 1 ? 1 : adultsParam,
          children: isNaN(childrenParam) || childrenParam < 0 ? 0 : childrenParam,
          infants: isNaN(infantsParam) || infantsParam < 0 ? 0 : infantsParam,
          cabinClass: cabinClassParam,
          ...(accountIdParam ? { businessAccountId: accountIdParam } : {}),
          ...(waiveMarkupParam ? { waiveMarkup: true } : {}),
        };

        const response: any = await apiClient.post('/flights/search', payload, {
          signal: controller.signal,
        });
        if (controller.signal.aborted) {
          return;
        }
        const data: FlightSearchResult = response?.data || response;
        setFlightData(data);

        const combinedList = [
          ...(data?.itineraries || []),
          ...(data?.returnItineraries || []),
        ];
        if (combinedList.length > 0) {
          const airlines = Array.from(new Set(combinedList.map((it) => it.airlineCode)));
          setSelectedAirlines(airlines);

          const highestFare = Math.max(...combinedList.map((it) => it.fare.totalSellingPrice));
          setMaxPrice(highestFare);
        }

        if (
          tripTypeParam === TripType.ROUND_TRIP &&
          Array.isArray(data?.returnItineraries)
        ) {
          setSelectedOutbound(data.itineraries?.[0] || null);
          setSelectedReturn(data.returnItineraries?.[0] || null);
        } else {
          setSelectedOutbound(null);
          setSelectedReturn(null);
        }
      } catch (err: any) {
        // Ignore aborted/canceled requests cleanly (StrictMode cleanup or superseded searches)
        if (
          controller.signal.aborted ||
          err?.name === 'CanceledError' ||
          err?.name === 'AbortError' ||
          err?.code === 'ERR_CANCELED' ||
          err?.message === 'canceled'
        ) {
          return;
        }

        console.warn('Flight search notice:', err?.message || err);
        setError(
          err?.message ||
          'The flight booking provider timed out while searching for live availability. Please retry your search.',
        );
      } finally {
        if (activeControllerRef.current === controller) {
          activeControllerRef.current = null;
          setLoading(false);
        }
      }
    },
    [
      hasSearch,
      origin,
      destination,
      departureDate,
      returnDate,
      tripTypeParam,
      adultsParam,
      childrenParam,
      infantsParam,
      cabinClassParam,
    ],
  );

  useEffect(() => {
    fetchFlights();
    return () => {
      if (activeControllerRef.current) {
        activeControllerRef.current.abort();
        activeControllerRef.current = null;
      }
    };
  }, [fetchFlights]);

  // Handle Select Flight (One-Way / Combined RT) or Round-Trip Pair -> FareRule & FareQuote Verification
  const handleSelectFlight = async (
    flight: FlightItinerary,
    returnFlight: FlightItinerary | null = null,
  ) => {
    if (selectingIndex) return; // Prevent duplicate rapid clicks

    setSelectingIndex(flight.resultIndex);
    setSelectionError(null);

    try {
      // 1. Revalidate live fare via FareQuote (both legs if split RT) and optionally fetch FareRules
      const [quoteRes, rulesRes] = await Promise.all([
        apiClient.post('/flights/fare-quote', {
          traceId: flight.traceId,
          resultIndex: flight.resultIndex,
          ...(returnFlight?.resultIndex ? { returnResultIndex: returnFlight.resultIndex } : {}),
        }),
        apiClient
          .post('/flights/fare-rules', {
            traceId: flight.traceId,
            resultIndex: flight.resultIndex,
          })
          .catch((err) => {
            console.warn('Optional FareRule lookup notice:', err.message);
            return null;
          }),
      ]);

      const quoteData = (quoteRes as any)?.data || quoteRes;
      const rulesData = (rulesRes as any)?.data || rulesRes;

      const displayedFare =
        Number(flight.fare.totalSellingPrice || 0) +
        Number(returnFlight?.fare?.totalSellingPrice || 0);
      const quotedFare = quoteData?.fare?.totalSellingPrice || displayedFare;

      // 2. Step 6: Fare Validation — Check if provider returned price change
      if (quoteData?.isPriceChanged && Math.abs(quotedFare - displayedFare) > 1) {
        setPriceChangeData({
          oldPrice: displayedFare,
          newPrice: quotedFare,
          difference: quotedFare - displayedFare,
          flight,
          returnFlight,
          quoteData,
          rulesData,
        });
        setSelectingIndex(null);
        return;
      }

      // 3. No price change — proceed directly to store selection and navigate
      proceedToReview(flight, quoteData, rulesData, returnFlight);
    } catch (err: any) {
      console.warn('Fare verification notice:', err?.message || err);
      setSelectionError(
        err?.message ||
          'The selected flight fare or seat availability could not be confirmed with the airline. Please try another flight.',
      );
      setSelectingIndex(null);
    }
  };

  const getScheduleKey = useCallback((f: FlightItinerary) => {
    const segKey = Array.isArray(f.segments) && f.segments.length > 0
      ? f.segments.map((s: any) => `${s.flightNumber || ''}:${s.departureTime || ''}:${s.arrivalTime || ''}`).join('|')
      : `${f.flightNumber}:${f.departure?.time}:${f.arrival?.time}`;
    return `${f.airlineCode}::${f.stops}::${segKey}`;
  }, []);

  const openFareOptionsModal = (
    flight: FlightItinerary,
    returnFlight: FlightItinerary | null = null,
  ) => {
    const allOutbound = flightData?.itineraries || [];
    const targetKey = getScheduleKey(flight);
    const matchingFamilyOptions = allOutbound
      .filter((candidate) => getScheduleKey(candidate) === targetKey)
      .sort((a, b) => a.fare.totalSellingPrice - b.fare.totalSellingPrice);

    setFareOptionsModalState({
      options: matchingFamilyOptions.length > 0 ? matchingFamilyOptions : [flight],
      returnFlight,
    });
  };

  const proceedToReview = (
    flight: FlightItinerary,
    quoteData: any,
    rulesData: any,
    returnFlight: FlightItinerary | null = null,
    ssrData: any = null,
  ) => {
    const selectedPackage = {
      flight,
      returnFlight,
      quote: quoteData,
      fareRules: rulesData?.fareRules || [],
      ssrData: ssrData || null,
      searchParams: {
        origin,
        destination,
        departureDate,
        returnDate,
        tripType: tripTypeParam,
        adults: adultsParam,
        children: childrenParam,
        infants: infantsParam,
        cabinClass: cabinClassParam,
      },
      ...(accountIdParam ? { businessAccountId: accountIdParam } : {}),
      ...(waiveMarkupParam ? { waiveMarkup: true } : {}),
      ...(adminContextParam ? { adminContext: adminContextParam } : {}),
      verifiedAt: new Date().toISOString(),
    };

    if (typeof window !== 'undefined') {
      sessionStorage.setItem('oneworld_booking_review', JSON.stringify(selectedPackage));
    }

    setSelectingIndex(null);
    setFareOptionsModalState(null);
    router.push('/flights/passengers');
  };

  const handleAcceptPriceChange = () => {
    if (!priceChangeData) return;
    const { flight, returnFlight, quoteData, rulesData } = priceChangeData;
    setPriceChangeData(null);
    proceedToReview(flight, quoteData, rulesData, returnFlight || null);
  };

  const handleDeclinePriceChange = () => {
    setPriceChangeData(null);
    setSelectingIndex(null);
  };

  const isSplitRoundTrip =
    tripTypeParam === TripType.ROUND_TRIP &&
    Array.isArray(flightData?.returnItineraries) &&
    !flightData?.isCombinedRoundTrip;

  const passengerLabel = formatPassengerLabel(
    isNaN(adultsParam) || adultsParam < 1 ? 1 : adultsParam,
    isNaN(childrenParam) || childrenParam < 0 ? 0 : childrenParam,
    isNaN(infantsParam) || infantsParam < 0 ? 0 : infantsParam,
  );

  // Available Airlines for Filter (across outbound + return)
  const availableAirlines = useMemo(() => {
    const all = [
      ...(flightData?.itineraries || []),
      ...(flightData?.returnItineraries || []),
    ];
    if (!all.length) return [];
    const map = new Map<string, { code: string; name: string; minFare: number }>();
    all.forEach((it) => {
      const existing = map.get(it.airlineCode);
      if (!existing || it.fare.totalSellingPrice < existing.minFare) {
        map.set(it.airlineCode, {
          code: it.airlineCode,
          name: it.airlineName,
          minFare: it.fare.totalSellingPrice,
        });
      }
    });
    return Array.from(map.values());
  }, [flightData]);

  // Min / Max Price in Result Set
  const priceRange = useMemo(() => {
    const all = [
      ...(flightData?.itineraries || []),
      ...(flightData?.returnItineraries || []),
    ];
    if (!all.length) return { min: 0, max: 50000 };
    const fares = all.map((it) => it.fare.totalSellingPrice);
    return {
      min: Math.min(...fares),
      max: Math.max(...fares),
    };
  }, [flightData]);

  const filterAndSortList = useCallback(
    (list?: FlightItinerary[]) => {
      if (!list) return [];
      return list
        .filter((flight) => {
          if (flight.stops === 0 && !stopFilter.direct) return false;
          if (flight.stops === 1 && !stopFilter.oneStop) return false;
          if (flight.stops > 1 && !stopFilter.multiStop) return false;
          if (selectedAirlines.length > 0 && !selectedAirlines.includes(flight.airlineCode)) {
            return false;
          }
          if (maxPrice !== null && flight.fare.totalSellingPrice > maxPrice) {
            return false;
          }
          return true;
        })
        .sort((a, b) => {
          if (sortBy === 'cheapest') {
            return a.fare.totalSellingPrice - b.fare.totalSellingPrice;
          }
          if (sortBy === 'fastest') {
            return a.durationMinutes - b.durationMinutes;
          }
          if (sortBy === 'earliest') {
            return new Date(a.departure.time).getTime() - new Date(b.departure.time).getTime();
          }
          return 0;
        });
    },
    [stopFilter, selectedAirlines, maxPrice, sortBy],
  );

  // Group identical flight schedules into one card showing the lowest available fare + fare option count
  const groupFlightsBySchedule = useCallback(
    (list: FlightItinerary[]) => {
      const grouped = new Map<string, FlightItinerary[]>();
      for (const item of list) {
        const key = getScheduleKey(item);
        const existing = grouped.get(key) || [];
        existing.push(item);
        grouped.set(key, existing);
      }
      return Array.from(grouped.values()).map((options) => {
        const sorted = [...options].sort(
          (a, b) => a.fare.totalSellingPrice - b.fare.totalSellingPrice,
        );
        return {
          ...sorted[0],
          fareOptionCount: sorted.length,
        };
      });
    },
    [getScheduleKey],
  );

  // Filtered & Sorted Flights (one clean card per flight schedule, showing lowest available fare)
  const displayedFlights = useMemo(
    () => groupFlightsBySchedule(filterAndSortList(flightData?.itineraries)),
    [groupFlightsBySchedule, filterAndSortList, flightData?.itineraries],
  );
  const displayedReturnFlights = useMemo(
    () => groupFlightsBySchedule(filterAndSortList(flightData?.returnItineraries)),
    [groupFlightsBySchedule, filterAndSortList, flightData?.returnItineraries],
  );

  const handleResetFilters = () => {
    setStopFilter({ direct: true, oneStop: true, multiStop: true });
    const all = [
      ...(flightData?.itineraries || []),
      ...(flightData?.returnItineraries || []),
    ];
    if (all.length) {
      setSelectedAirlines(Array.from(new Set(all.map((it) => it.airlineCode))));
      setMaxPrice(priceRange.max);
    }
  };

  const formatTime = (isoString?: string) => {
    if (!isoString) return '--:--';
    const date = new Date(isoString);
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
  };

  const formatDuration = (minutes: number) => {
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return `${h}h ${m}m`;
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Price Change Acceptance Modal (Step 6) */}
      {priceChangeData && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-5 animate-in fade-in zoom-in-95">
            <div className="flex items-start justify-between">
              <div className="flex items-center space-x-3">
                <div className="w-10 h-10 rounded-full bg-amber-100 flex items-center justify-center text-amber-700">
                  <TrendingUp className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">Airline Fare Update</h3>
                  <p className="text-xs text-slate-500">Live price verified via Fare Quote</p>
                </div>
              </div>
              <button
                onClick={handleDeclinePriceChange}
                className="text-slate-400 hover:text-slate-600 p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
              <div className="flex justify-between items-center text-xs gap-2">
                <span className="text-slate-500">Flight:</span>
                <span className="font-semibold text-slate-900 flex items-center gap-2">
                  <AirlineLogo
                    airlineCode={priceChangeData.flight.airlineCode}
                    airlineName={priceChangeData.flight.airlineName}
                    size="xs"
                  />
                  <span>
                    {priceChangeData.flight.airlineName} ({priceChangeData.flight.flightNumber})
                  </span>
                </span>
              </div>
              <div className="flex justify-between items-center text-xs">
                <span className="text-slate-500">Previously Displayed Fare:</span>
                <span className="text-slate-700 font-semibold line-through">
                  ₹{priceChangeData.oldPrice.toLocaleString('en-IN')}
                </span>
              </div>
              <div className="flex justify-between items-center text-sm border-t border-slate-200 pt-2 font-bold">
                <span className="text-slate-900">Updated Confirmed Fare:</span>
                <span className="text-brand-800 text-base">
                  ₹{priceChangeData.newPrice.toLocaleString('en-IN')}
                </span>
              </div>
              <div className="text-[11px] text-amber-700 bg-amber-50 rounded p-2">
                Price difference:{' '}
                {priceChangeData.difference > 0 ? '+' : ''}₹
                {priceChangeData.difference.toLocaleString('en-IN')}. Airline fares adjust dynamically based on live inventory availability.
              </div>
            </div>

            <div className="flex flex-col-reverse sm:flex-row gap-2.5">
              <Button
                variant="outline"
                className="w-full sm:w-1/2"
                onClick={handleDeclinePriceChange}
              >
                Cancel &amp; Re-select
              </Button>
              <Button
                variant="primary"
                className="w-full sm:w-1/2 font-semibold"
                onClick={handleAcceptPriceChange}
              >
                Accept &amp; Proceed
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Search Header Summary */}
      <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          {hasSearch ? (
            <div className="flex flex-wrap items-center gap-3 text-xl font-bold text-slate-900">
              <span className="text-brand-800">{origin}</span>
              <ArrowRight className="w-5 h-5 text-brand-600" />
              <span className="text-brand-800">{destination}</span>
              <Badge variant="default" className="text-xs bg-brand-50 text-brand-800 border-brand-200">
                Outbound: {departureDate}
              </Badge>
              {tripTypeParam === TripType.ROUND_TRIP && returnDate && (
                <Badge variant="outline" className="text-xs border-emerald-200 bg-emerald-50 text-emerald-800">
                  Return: {returnDate}
                </Badge>
              )}
              <Badge variant="outline" className="text-xs">
                {passengerLabel}
              </Badge>
            </div>
          ) : (
            <h1 className="text-xl font-bold text-slate-900">Flight Search Results</h1>
          )}
          <p className="text-xs text-slate-500 mt-1">
            Real-time scheduled flight availability
            {flightData
              ? isSplitRoundTrip
                ? ` • ${flightData.resultsCount} outbound, ${flightData.returnResultsCount ?? flightData.returnItineraries?.length ?? 0} return flights`
                : flightData.resultsCount
                  ? ` • Found ${flightData.resultsCount} scheduled flights`
                  : ''
              : ''}
          </p>
        </div>
        <div className="flex items-center space-x-3">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowModifySearch((prev) => !prev)}
          >
            {showModifySearch ? 'Close Search' : 'Modify Search'}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => fetchFlights(true)}
            disabled={loading}
            title={loading ? 'Searching in progress...' : 'Refresh availability'}
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </Button>
        </div>
      </div>

      {/* Expandable Modify Search Panel */}
      {showModifySearch && (
        <div className="bg-slate-50 p-6 rounded-2xl border border-slate-200 shadow-sm animate-in fade-in slide-in-from-top-2">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-bold text-slate-800 uppercase tracking-wide">
              Modify Your Flight Search
            </h2>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setShowModifySearch(false)}
            >
              <X className="w-4 h-4 mr-1" />
              Close
            </Button>
          </div>
          <FlightSearchForm
            initialValues={{
              origin,
              destination,
              departureDate,
              returnDate: returnDate || undefined,
              tripType: tripTypeParam,
              adults: adultsParam,
              children: childrenParam,
              infants: infantsParam,
              cabinClass: cabinClassParam,
            }}
            onSearchSubmitted={() => setShowModifySearch(false)}
          />
        </div>
      )}

      {/* Selection Error Banner */}
      {selectionError && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-center justify-between gap-4 animate-in fade-in">
          <div className="flex items-center space-x-3">
            <AlertCircle className="w-5 h-5 text-amber-600 shrink-0" />
            <p className="text-xs text-amber-900 font-medium">{selectionError}</p>
          </div>
          <Button
            size="sm"
            variant="outline"
            className="text-xs text-amber-800 border-amber-300 hover:bg-amber-100"
            onClick={() => setSelectionError(null)}
          >
            Dismiss
          </Button>
        </div>
      )}

      {/* Main Container */}
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-8 items-start">
        {/* Filters Sidebar */}
        <aside className="lg:col-span-1 space-y-6 lg:sticky lg:top-20 lg:self-start">
          <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm space-y-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-bold text-slate-900 flex items-center">
                <Filter className="w-4 h-4 mr-1.5 text-slate-500" />
                Filters
              </h3>
              <button
                type="button"
                onClick={handleResetFilters}
                className="text-xs text-brand-700 hover:text-brand-900 font-semibold"
              >
                Reset All
              </button>
            </div>

            {/* Stops Filter */}
            <div>
              <h4 className="text-xs font-semibold text-slate-700 uppercase tracking-wider mb-2.5">
                Stops
              </h4>
              <div className="space-y-2 text-xs text-slate-600">
                <label className="flex items-center space-x-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={stopFilter.direct}
                    onChange={(e) =>
                      setStopFilter((prev) => ({ ...prev, direct: e.target.checked }))
                    }
                    className="rounded text-brand-700 focus:ring-brand-700"
                  />
                  <span>Direct flights only</span>
                </label>
                <label className="flex items-center space-x-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={stopFilter.oneStop}
                    onChange={(e) =>
                      setStopFilter((prev) => ({ ...prev, oneStop: e.target.checked }))
                    }
                    className="rounded text-brand-700 focus:ring-brand-700"
                  />
                  <span>1 Stop</span>
                </label>
                <label className="flex items-center space-x-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={stopFilter.multiStop}
                    onChange={(e) =>
                      setStopFilter((prev) => ({ ...prev, multiStop: e.target.checked }))
                    }
                    className="rounded text-brand-700 focus:ring-brand-700"
                  />
                  <span>2+ Stops</span>
                </label>
              </div>
            </div>

            {/* Airlines Filter */}
            {availableAirlines.length > 0 && (
              <div className="pt-3 border-t border-slate-100">
                <h4 className="text-xs font-semibold text-slate-700 uppercase tracking-wider mb-2.5">
                  Airlines
                </h4>
                <div className="space-y-2 text-xs text-slate-600 max-h-48 overflow-y-auto pr-1">
                  {availableAirlines.map((airline) => {
                    const isChecked = selectedAirlines.includes(airline.code);
                    return (
                      <label
                        key={airline.code}
                        className="flex items-center justify-between cursor-pointer"
                      >
                        <div className="flex items-center space-x-2">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setSelectedAirlines((prev) => [...prev, airline.code]);
                              } else {
                                setSelectedAirlines((prev) =>
                                  prev.filter((c) => c !== airline.code),
                                );
                              }
                            }}
                            className="rounded text-brand-700 focus:ring-brand-700"
                          />
                          <AirlineLogo
                            airlineCode={airline.code}
                            airlineName={airline.name}
                            size="xs"
                          />
                          <span className="font-medium text-slate-800">{airline.name}</span>
                        </div>
                        <span className="text-[11px] text-slate-400">
                          ₹{airline.minFare.toLocaleString('en-IN')}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Price Filter */}
            {priceRange.max > priceRange.min && (
              <div className="pt-3 border-t border-slate-100">
                <div className="flex items-center justify-between mb-2">
                  <h4 className="text-xs font-semibold text-slate-700 uppercase tracking-wider">
                    Max Price
                  </h4>
                  <span className="text-xs font-bold text-brand-800">
                    ₹{(maxPrice || priceRange.max).toLocaleString('en-IN')}
                  </span>
                </div>
                <input
                  type="range"
                  min={priceRange.min}
                  max={priceRange.max}
                  step={200}
                  value={maxPrice || priceRange.max}
                  onChange={(e) => setMaxPrice(Number(e.target.value))}
                  className="w-full h-1.5 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-brand-700"
                />
                <div className="flex justify-between text-[11px] text-slate-400 mt-1">
                  <span>₹{priceRange.min.toLocaleString('en-IN')}</span>
                  <span>₹{priceRange.max.toLocaleString('en-IN')}</span>
                </div>
              </div>
            )}
          </div>
        </aside>

        {/* Results Stream */}
        <main className="lg:col-span-3 space-y-4">
          {/* Controls Bar: Count & Sorting */}
          {hasSearch && !loading && !error && flightData && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between bg-white p-3.5 px-5 rounded-xl border border-slate-200 shadow-sm gap-3">
              <span className="text-xs font-semibold text-slate-600">
                {isSplitRoundTrip ? (
                  <>
                    Outbound:{' '}
                    <span className="font-bold text-slate-900">{displayedFlights.length}</span> of{' '}
                    <span className="font-bold text-slate-900">{flightData.resultsCount}</span>
                    {' · '}
                    Return:{' '}
                    <span className="font-bold text-slate-900">{displayedReturnFlights.length}</span> of{' '}
                    <span className="font-bold text-slate-900">
                      {flightData.returnResultsCount ?? flightData.returnItineraries?.length ?? 0}
                    </span>
                  </>
                ) : (
                  <>
                    Showing{' '}
                    <span className="font-bold text-slate-900">{displayedFlights.length}</span> of{' '}
                    <span className="font-bold text-slate-900">{flightData.resultsCount}</span> flights
                  </>
                )}
              </span>
              <div className="flex items-center space-x-2 text-xs">
                <SlidersHorizontal className="w-3.5 h-3.5 text-slate-400" />
                <span className="text-slate-500 font-medium">Sort by:</span>
                <select
                  value={sortBy}
                  onChange={(e: any) => setSortBy(e.target.value)}
                  className="bg-slate-50 border border-slate-200 rounded-md px-2.5 py-1 text-xs font-medium text-slate-800 focus:outline-none focus:ring-1 focus:ring-brand-700"
                >
                  <option value="cheapest">Price (Lowest first)</option>
                  <option value="fastest">Duration (Shortest first)</option>
                  <option value="earliest">Departure (Earliest first)</option>
                </select>
              </div>
            </div>
          )}

          {/* Loading Skeletons */}
          {loading && (
            <div className="space-y-4">
              {[1, 2, 3, 4].map((i) => (
                <div
                  key={i}
                  className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm space-y-4"
                >
                  <div className="flex justify-between items-center">
                    <Skeleton className="h-6 w-32" />
                    <Skeleton className="h-6 w-24" />
                  </div>
                  <div className="flex justify-between items-center py-4">
                    <Skeleton className="h-10 w-24" />
                    <Skeleton className="h-4 w-32" />
                    <Skeleton className="h-10 w-24" />
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Error Banner */}
          {!loading && error && (
            <div className="bg-red-50 border border-red-200 rounded-xl p-6 text-center space-y-3">
              <div className="w-12 h-12 rounded-full bg-red-100 flex items-center justify-center mx-auto text-red-600">
                <AlertCircle className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-red-900">
                  {error.toLowerCase().includes('timed out') || error.toLowerCase().includes('timeout')
                    ? 'Flight Search Provider Timed Out'
                    : 'Flight Search Notice'}
                </h3>
                <p className="text-xs text-red-600 mt-1 max-w-md mx-auto">{error}</p>
                {error.toLowerCase().includes('timed out') && (
                  <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                    The live airline reservation network took too long to return availability for {departureDate}. You can retry or choose an adjacent travel date.
                  </p>
                )}
              </div>
              <div className="flex items-center justify-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => fetchFlights(true)}
                  disabled={loading}
                >
                  <RefreshCw className={`w-4 h-4 mr-2 ${loading ? 'animate-spin' : ''}`} />
                  {loading ? 'Searching Availability...' : 'Try Again'}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setShowModifySearch(true)}
                >
                  Change Date or Route
                </Button>
              </div>
            </div>
          )}

          {/* Empty State: No search performed or 0 flights found in all directions */}
          {!loading &&
            !error &&
            (!hasSearch ||
              (displayedFlights.length === 0 &&
                (!isSplitRoundTrip || displayedReturnFlights.length === 0))) && (
            <div className="bg-white p-12 rounded-2xl border border-slate-200 shadow-sm text-center space-y-4">
              <div className="w-16 h-16 rounded-full bg-slate-50 border border-slate-200 flex items-center justify-center mx-auto text-slate-400">
                <Search className="w-8 h-8" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-bold text-slate-900">
                  {hasSearch ? 'No Scheduled Flights Found' : 'Ready to Search Flights'}
                </h3>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  {hasSearch
                    ? flightData?.resultsCount || flightData?.returnResultsCount
                      ? 'No flights match your active filters. Try resetting stops, airline selections, or price limit.'
                      : flightData?.providerMessage
                        ? `${flightData.providerMessage} for ${origin} ${tripTypeParam === TripType.ROUND_TRIP ? '⇄' : '→'} ${destination} (${departureDate}${returnDate ? ` to ${returnDate}` : ''}).`
                        : `No live flights currently returned for route ${origin} ${tripTypeParam === TripType.ROUND_TRIP ? '⇄' : '→'} ${destination} on ${departureDate}${returnDate ? ` / ${returnDate}` : ''}. Please adjust dates or airports.`
                    : 'Enter origin and destination airports on the homepage search to query real-time flight availability.'}
                </p>
              </div>
              {hasSearch && (flightData?.resultsCount || flightData?.returnResultsCount) ? (
                <Button size="sm" variant="outline" onClick={handleResetFilters}>
                  Reset All Filters
                </Button>
              ) : (
                <Link href="/" className="inline-block pt-2">
                  <Button size="sm" variant="primary">
                    <Plane className="w-4 h-4 mr-2" />
                    Start New Flight Search
                  </Button>
                </Link>
              )}
            </div>
          )}

          {/* Split Round-Trip View (Outbound + Return side-by-side / stacked) */}
          {!loading && !error && isSplitRoundTrip && (flightData?.resultsCount || flightData?.returnResultsCount) ? (
            <div className="space-y-4">
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 items-start">
                {/* Outbound Column */}
                <div className="space-y-3">
                  <div className="bg-slate-900 text-white px-4 py-3 rounded-xl flex items-center justify-between">
                    <div>
                      <div className="text-[10px] uppercase tracking-wider text-sky-300 font-bold">
                        1. Outbound Journey
                      </div>
                      <div className="text-sm font-bold">
                        {origin} → {destination} · {departureDate}
                      </div>
                    </div>
                    <Badge className="bg-slate-800 text-slate-200 border-slate-700 text-[11px]">
                      {displayedFlights.length} flights
                    </Badge>
                  </div>

                  {displayedFlights.length === 0 ? (
                    <div className="bg-white p-6 rounded-xl border border-amber-200 text-center text-xs text-amber-800 space-y-1">
                      <div className="font-bold">No Outbound Flights Available</div>
                      <div>No outbound flights found for {origin} → {destination} on {departureDate}.</div>
                    </div>
                  ) : (
                    displayedFlights.map((flight) => {
                      const isPicked = selectedOutbound?.resultIndex === flight.resultIndex;
                      return (
                        <div
                          key={flight.resultIndex}
                          onClick={() => setSelectedOutbound(flight)}
                          className={`cursor-pointer bg-white p-4 rounded-xl border transition-all space-y-3 ${
                            isPicked
                              ? 'border-brand-700 ring-2 ring-brand-100 shadow-md bg-brand-50/20'
                              : 'border-slate-200 shadow-sm hover:border-brand-300'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
                            <AirlineCarrierHeader
                              airlineCode={flight.airlineCode}
                              airlineName={flight.airlineName}
                              flightNumber={flight.flightNumber}
                              segments={flight.segments}
                              size="sm"
                            />
                            {isPicked ? (
                              <Badge className="bg-brand-700 text-white text-[10px] flex items-center gap-1">
                                <CheckCircle2 className="w-3 h-3" /> Selected Outbound
                              </Badge>
                            ) : (
                              <Badge variant="outline" className="text-[10px]">
                                {flight.refundable ? 'Refundable' : 'Non-Refundable'}
                              </Badge>
                            )}
                          </div>

                          <div className="grid grid-cols-3 items-center gap-2 py-1">
                            <div>
                              <div className="text-lg font-bold text-slate-900">{formatTime(flight.departure.time)}</div>
                              <div className="text-[11px] font-semibold text-slate-600">{flight.departure.airport}</div>
                            </div>
                            <div className="text-center text-[11px] text-slate-500">
                              <div>{formatDuration(flight.durationMinutes)}</div>
                              <div className="border-t border-slate-300 my-1" />
                              <div className={flight.stops === 0 ? 'text-emerald-600 font-semibold' : 'text-amber-600 font-semibold'}>
                                {flight.stops === 0 ? 'Non-Stop' : `${flight.stops} Stop`}
                              </div>
                            </div>
                            <div className="text-right">
                              <div className="text-lg font-bold text-slate-900">{formatTime(flight.arrival.time)}</div>
                              <div className="text-[11px] font-semibold text-slate-600">{flight.arrival.airport}</div>
                            </div>
                          </div>

                          {Array.isArray(flight.segments) && flight.segments.length > 1 && (
                            <FlightSegmentsBreakdown segments={flight.segments} compact />
                          )}

                          <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
                            <span className="text-[11px] text-slate-500">
                              {flight.segments[0]?.baggageAllowance || '15 Kg'} · {passengerLabel}
                            </span>
                            <div className="flex items-center gap-2.5">
                              <span className="text-base font-extrabold text-brand-900 tabular-nums">
                                {formatCurrency(flight.fare.totalSellingPrice, flight.fare.currency || 'INR')}
                              </span>
                              <Button
                                type="button"
                                size="sm"
                                variant={isPicked ? 'primary' : 'outline'}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedOutbound(flight);
                                }}
                                className="text-xs h-8 px-3"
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

                {/* Return Column */}
                <div className="space-y-3">
                  <div className="bg-emerald-950 text-white px-4 py-3 rounded-xl flex items-center justify-between">
                    <div>
                      <div className="text-[10px] uppercase tracking-wider text-emerald-300 font-bold">
                        2. Return Journey
                      </div>
                      <div className="text-sm font-bold">
                        {destination} → {origin} · {returnDate || ''}
                      </div>
                    </div>
                    <Badge className="bg-emerald-900 text-emerald-100 border-emerald-700 text-[11px]">
                      {displayedReturnFlights.length} flights
                    </Badge>
                  </div>

                  {displayedReturnFlights.length === 0 ? (
                    <div className="bg-white p-6 rounded-xl border border-amber-200 text-center text-xs text-amber-800 space-y-1">
                      <div className="font-bold">No Return Flights Available</div>
                      <div>
                        No return flights found for {destination} → {origin} on {returnDate}. Please try another return date.
                      </div>
                    </div>
                  ) : (
                    displayedReturnFlights.map((flight) => {
                      const isPicked = selectedReturn?.resultIndex === flight.resultIndex;
                      return (
                        <div
                          key={flight.resultIndex}
                          onClick={() => setSelectedReturn(flight)}
                          className={`cursor-pointer bg-white p-4 rounded-xl border transition-all space-y-3 ${
                            isPicked
                              ? 'border-emerald-600 ring-2 ring-emerald-100 shadow-md bg-emerald-50/20'
                              : 'border-slate-200 shadow-sm hover:border-emerald-300'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
                            <AirlineCarrierHeader
                              airlineCode={flight.airlineCode}
                              airlineName={flight.airlineName}
                              flightNumber={flight.flightNumber}
                              segments={flight.segments}
                              size="sm"
                            />
                            {isPicked ? (
                              <Badge className="bg-emerald-700 text-white text-[10px] flex items-center gap-1">
                                <CheckCircle2 className="w-3 h-3" /> Selected Return
                              </Badge>
                            ) : (
                              <Badge variant="outline" className="text-[10px]">
                                {flight.refundable ? 'Refundable' : 'Non-Refundable'}
                              </Badge>
                            )}
                          </div>

                          <div className="grid grid-cols-3 items-center gap-2 py-1">
                            <div>
                              <div className="text-lg font-bold text-slate-900">{formatTime(flight.departure.time)}</div>
                              <div className="text-[11px] font-semibold text-slate-600">{flight.departure.airport}</div>
                            </div>
                            <div className="text-center text-[11px] text-slate-500">
                              <div>{formatDuration(flight.durationMinutes)}</div>
                              <div className="border-t border-slate-300 my-1" />
                              <div className={flight.stops === 0 ? 'text-emerald-600 font-semibold' : 'text-amber-600 font-semibold'}>
                                {flight.stops === 0 ? 'Non-Stop' : `${flight.stops} Stop`}
                              </div>
                            </div>
                            <div className="text-right">
                              <div className="text-lg font-bold text-slate-900">{formatTime(flight.arrival.time)}</div>
                              <div className="text-[11px] font-semibold text-slate-600">{flight.arrival.airport}</div>
                            </div>
                          </div>

                          {Array.isArray(flight.segments) && flight.segments.length > 1 && (
                            <FlightSegmentsBreakdown segments={flight.segments} compact />
                          )}

                          <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
                            <span className="text-[11px] text-slate-500">
                              {flight.segments[0]?.baggageAllowance || '15 Kg'} · {passengerLabel}
                            </span>
                            <div className="flex items-center gap-2.5">
                              <span className="text-base font-extrabold text-brand-900 tabular-nums">
                                {formatCurrency(flight.fare.totalSellingPrice, flight.fare.currency || 'INR')}
                              </span>
                              <Button
                                type="button"
                                size="sm"
                                variant={isPicked ? 'primary' : 'outline'}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedReturn(flight);
                                }}
                                className="text-xs h-8 px-3"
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
              </div>

              <RoundTripSelectionBar
                outbound={selectedOutbound}
                returnFlight={selectedReturn}
                origin={origin}
                destination={destination}
                departureDate={departureDate}
                returnDate={returnDate}
                passengerLabel={passengerLabel}
                actionLabel="View Fare Options"
                isSubmitting={false}
                disabled={!selectedOutbound || !selectedReturn}
                onProceed={() => {
                  if (selectedOutbound && selectedReturn) {
                    openFareOptionsModal(selectedOutbound, selectedReturn);
                  }
                }}
              />
            </div>
          ) : null}

          {/* One-Way or Combined Round-Trip Flight Results Cards */}
          {!loading &&
            !error &&
            !isSplitRoundTrip &&
            displayedFlights.map((flight) => {
              const isSelecting = selectingIndex === flight.resultIndex;
              return (
                <div
                  key={flight.resultIndex}
                  className={`bg-white p-5 sm:p-6 rounded-xl border transition-all space-y-4 ${isSelecting
                    ? 'border-brand-600 ring-2 ring-brand-100 shadow-md'
                    : 'border-slate-200 shadow-sm hover:shadow-md'
                    }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-slate-100 gap-3">
                    <AirlineCarrierHeader
                      airlineCode={flight.airlineCode}
                      airlineName={flight.airlineName}
                      flightNumber={flight.flightNumber}
                      segments={flight.segments}
                      size="md"
                    />
                    <div className="flex items-center space-x-2">
                      {flight.isCombinedRoundTrip && (
                        <Badge variant="outline" className="text-[11px] bg-brand-50 text-brand-800 border-brand-200">
                          Round-Trip Fare
                        </Badge>
                      )}
                      {flight.isLcc && (
                        <Badge variant="outline" className="text-[11px] bg-slate-100 text-slate-600">
                          LCC Special
                        </Badge>
                      )}
                      <Badge
                        variant="outline"
                        className={`text-[11px] ${flight.refundable
                          ? 'border-emerald-200 text-emerald-700 bg-emerald-50'
                          : 'border-amber-200 text-amber-700 bg-amber-50'
                          }`}
                      >
                        {flight.refundable ? 'Refundable' : 'Non-Refundable'}
                      </Badge>
                    </div>
                  </div>

                  {/* Flight Schedule Row */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 items-center gap-4 py-2">
                    {/* Departure */}
                    <div>
                      <span className="text-2xl font-bold text-slate-900">
                        {formatTime(flight.departure.time)}
                      </span>
                      <div className="text-xs font-semibold text-slate-700 mt-0.5">
                        {flight.departure.airport}
                        {flight.departure.terminal ? ` (T${flight.departure.terminal})` : ''}
                      </div>
                      <p className="text-[11px] text-slate-400 truncate max-w-[180px]">
                        {flight.departure.airportName || origin}
                      </p>
                    </div>

                    {/* Flight Duration & Stops */}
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
                        className={`inline-block text-[11px] font-semibold ${flight.stops === 0 ? 'text-emerald-600' : 'text-amber-600'
                          }`}
                      >
                        {flight.stops === 0 ? 'Non-Stop' : `${flight.stops} Stop`}
                      </span>
                    </div>

                    {/* Arrival */}
                    <div className="sm:text-right">
                      <span className="text-2xl font-bold text-slate-900">
                        {formatTime(flight.arrival.time)}
                      </span>
                      <div className="text-xs font-semibold text-slate-700 mt-0.5">
                        {flight.arrival.airport}
                        {flight.arrival.terminal ? ` (T${flight.arrival.terminal})` : ''}
                      </div>
                      <p className="text-[11px] text-slate-400 truncate max-w-[180px] sm:ml-auto">
                        {flight.arrival.airportName || destination}
                      </p>
                    </div>
                  </div>

                  {/* Combined Return Leg (for international / SpecialReturn combined offers) */}
                  {flight.isCombinedRoundTrip && flight.returnLeg && (
                    <CombinedReturnLegPreview
                      returnLeg={flight.returnLeg}
                      returnDate={returnDate}
                    />
                  )}

                  {/* Connecting Flight Segments */}
                  {Array.isArray(flight.segments) && flight.segments.length > 1 && (
                    <FlightSegmentsBreakdown segments={flight.segments} compact />
                  )}

                  {/* Bottom Row: Baggage, Price & CTA */}
                  <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
                      <span className="flex items-center">
                        <Luggage className="w-3.5 h-3.5 mr-1.5 text-slate-400" />
                        Check-in: {flight.segments[0]?.baggageAllowance || 'Per airline policy'}
                      </span>
                      <span className="flex items-center">
                        <ShieldCheck className="w-3.5 h-3.5 mr-1.5 text-slate-400" />
                        Cabin: {flight.segments[0]?.cabinBaggage || '7 Kg'}
                      </span>
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-center justify-between sm:justify-end gap-3 sm:gap-4">
                      <div className="flex items-baseline justify-between sm:block sm:text-right">
                        <span className="text-xl font-extrabold text-brand-900 tabular-nums">
                          {formatCurrency(flight.fare.totalSellingPrice, flight.fare.currency || 'INR')}
                        </span>
                        <p className="text-[10px] text-slate-400">
                          Lowest fare · {passengerLabel}
                          {flight.fareOptionCount && flight.fareOptionCount > 1
                            ? ` · ${flight.fareOptionCount} fare options`
                            : ''}
                        </p>
                      </div>

                      <Button
                        size="sm"
                        variant="primary"
                        onClick={() => openFareOptionsModal(flight)}
                        className="px-5 font-semibold w-full sm:w-auto sm:min-w-[155px]"
                      >
                        <span>View Fare Options</span>
                      </Button>
                    </div>
                  </div>
                </div>
              );
            })}
        </main>
      </div>

      {/* Same-Tab Fare Options Modal */}
      {fareOptionsModalState && (
        <FareOptionsModal
          open={Boolean(fareOptionsModalState)}
          onClose={() => setFareOptionsModalState(null)}
          fareOptions={fareOptionsModalState.options}
          returnFlight={fareOptionsModalState.returnFlight}
          businessAccountId={accountIdParam || undefined}
          waiveMarkup={waiveMarkupParam}
          onProceed={({ selectedFlight, returnFlight: retFlight, quoteData, rulesData, ssrData }) =>
            proceedToReview(
              selectedFlight as unknown as FlightItinerary,
              quoteData,
              rulesData,
              (retFlight as unknown as FlightItinerary) || null,
              ssrData,
            )
          }
        />
      )}

      {/* Full Inline Booking Flow */}
      {bookingFlight && (
        <InlineBookingModal
          flight={bookingFlight}
          returnFlight={bookingReturnFlight}
          searchParams={{
            origin,
            destination,
            departureDate,
            returnDate,
            adults: adultsParam,
            children: childrenParam,
            infants: infantsParam,
            cabinClass: cabinClassParam,
          }}
          accountType="INDIVIDUAL"
          onClose={() => {
            setBookingFlight(null);
            setBookingReturnFlight(null);
            setSelectingIndex(null);
          }}
          onBookingSuccess={() => { }}
        />
      )}
    </div>
  );
}
