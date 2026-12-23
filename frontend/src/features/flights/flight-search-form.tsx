'use client';

import React, { useState, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Plane, Users, ArrowRightLeft, AlertCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { TripType, CabinClass } from '@/types';
import { AirportAutocomplete } from './airport-autocomplete';

interface FlightSearchFormProps {
  initialValues?: {
    tripType?: TripType;
    origin?: string;
    destination?: string;
    departureDate?: string;
    returnDate?: string;
    adults?: number;
    children?: number;
    infants?: number;
    cabinClass?: CabinClass;
  };
  targetRoute?: string;
  extraParams?: Record<string, string | undefined>;
  onSearchSubmitted?: () => void;
  className?: string;
}

export function FlightSearchForm({
  initialValues,
  targetRoute = '/flights',
  extraParams,
  onSearchSubmitted,
  className = '',
}: FlightSearchFormProps) {
  const router = useRouter();
  const searchParams = useSearchParams();

  // Helper to extract and normalize query param
  const getParam = (key: string): string => searchParams.get(key) || '';

  // 1. Independent State Initialization (from props or URL query params)
  const initialOrigin = (initialValues?.origin || getParam('origin') || '').trim().toUpperCase();
  const rawInitialDest = (initialValues?.destination || getParam('destination') || '').trim().toUpperCase();
  // Prevent duplicate initialization if URL or props contain identical airports
  const initialDest = initialOrigin && rawInitialDest && initialOrigin === rawInitialDest ? '' : rawInitialDest;

  const [tripType, setTripType] = useState<TripType>(
    initialValues?.tripType || (getParam('tripType') as TripType) || TripType.ONE_WAY,
  );
  const [origin, setOrigin] = useState<string>(initialOrigin);
  const [destination, setDestination] = useState<string>(initialDest);
  const [departureDate, setDepartureDate] = useState<string>(
    initialValues?.departureDate || getParam('departureDate') || '',
  );
  const [returnDate, setReturnDate] = useState<string>(
    initialValues?.returnDate || getParam('returnDate') || '',
  );
  const [adults, setAdults] = useState<number>(
    initialValues?.adults || parseInt(getParam('adults') || '1', 10) || 1,
  );
  const [children, setChildren] = useState<number>(
    initialValues?.children || parseInt(getParam('children') || '0', 10) || 0,
  );
  const [infants, setInfants] = useState<number>(
    initialValues?.infants || parseInt(getParam('infants') || '0', 10) || 0,
  );
  const [cabinClass, setCabinClass] = useState<CabinClass>(
    initialValues?.cabinClass || (getParam('cabinClass') as CabinClass) || CabinClass.ECONOMY,
  );

  // Validation & Error States
  const [validationError, setValidationError] = useState<string | null>(
    initialOrigin && rawInitialDest && initialOrigin === rawInitialDest
      ? 'Destination airport was cleared because origin and destination cannot be the same'
      : null,
  );

  // Sync state if query parameters change externally (e.g. Modify Search navigation)
  useEffect(() => {
    const urlOrigin = (getParam('origin') || '').trim().toUpperCase();
    const urlDest = (getParam('destination') || '').trim().toUpperCase();

    if (urlOrigin) {
      setOrigin(urlOrigin);
    }
    if (urlDest) {
      if (urlOrigin && urlOrigin === urlDest) {
        setDestination('');
        setValidationError('Destination airport cannot be the same as origin airport');
      } else {
        setDestination(urlDest);
      }
    }
    if (getParam('departureDate')) setDepartureDate(getParam('departureDate'));
    if (getParam('returnDate')) setReturnDate(getParam('returnDate'));
    if (getParam('tripType')) setTripType((getParam('tripType') as TripType) || TripType.ONE_WAY);
    if (getParam('cabinClass')) setCabinClass((getParam('cabinClass') as CabinClass) || CabinClass.ECONOMY);
    if (getParam('adults')) setAdults(parseInt(getParam('adults') || '1', 10));
    if (getParam('children')) setChildren(parseInt(getParam('children') || '0', 10));
    if (getParam('infants')) setInfants(parseInt(getParam('infants') || '0', 10));
  }, [searchParams]);

  // Handle Origin Change with Conflict Guard
  const handleOriginChange = (newOriginRaw: string) => {
    const newOrigin = newOriginRaw.trim().toUpperCase();
    setOrigin(newOrigin);

    if (newOrigin && destination && newOrigin === destination.trim().toUpperCase()) {
      if (newOrigin.length === 3) {
        setDestination('');
        setValidationError('Destination airport was cleared because it cannot match origin');
      } else {
        setValidationError('Origin and destination airport cannot be the same');
      }
    } else {
      setValidationError(null);
    }
  };

  // Handle Destination Change with Conflict Guard
  const handleDestinationChange = (newDestRaw: string) => {
    const newDest = newDestRaw.trim().toUpperCase();
    setDestination(newDest);

    if (newDest && origin && newDest === origin.trim().toUpperCase()) {
      if (newDest.length === 3) {
        setDestination('');
        setValidationError('Destination cannot be the same as origin airport');
      } else {
        setValidationError('Destination airport cannot be the same as origin airport');
      }
    } else {
      setValidationError(null);
    }
  };

  // Airport Swap with Conflict Guard
  const handleSwapAirports = () => {
    if (!origin && !destination) return;
    const tempOrigin = origin;
    const tempDest = destination;

    if (tempOrigin && tempDest && tempOrigin === tempDest) {
      setValidationError('Cannot swap identical airports');
      return;
    }

    setOrigin(tempDest);
    setDestination(tempOrigin);
    setValidationError(null);
  };

  // Submit Handler with Strict Pre-flight Validation
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    const normOrigin = origin.trim().toUpperCase();
    const normDest = destination.trim().toUpperCase();

    // 1. Origin Required
    if (!normOrigin) {
      setValidationError('Origin airport is required');
      return;
    }

    // 2. Destination Required
    if (!normDest) {
      setValidationError('Destination airport is required');
      return;
    }

    // 3. Length Validation
    if (normOrigin.length !== 3 || normDest.length !== 3) {
      setValidationError('Airport codes must be 3-letter IATA codes (e.g. DEL, BOM)');
      return;
    }

    // 4. Different Airports Validation
    if (normOrigin === normDest) {
      setValidationError('Origin and destination airport cannot be the same');
      return;
    }

    // 5. Departure Date Required
    if (!departureDate) {
      setValidationError('Departure date is required');
      return;
    }

    // 6. Return Date Validation for Round-Trip
    if (tripType === TripType.ROUND_TRIP) {
      if (!returnDate) {
        setValidationError('Return date is required for round-trip flights');
        return;
      }
      if (returnDate < departureDate) {
        setValidationError('Return date must be on or after departure date');
        return;
      }
    }

    setValidationError(null);

    const query = new URLSearchParams({
      tripType,
      origin: normOrigin,
      destination: normDest,
      departureDate,
      adults: adults.toString(),
      children: children.toString(),
      infants: infants.toString(),
      cabinClass,
    });

    if (tripType === TripType.ROUND_TRIP && returnDate) {
      query.set('returnDate', returnDate);
    }

    if (extraParams) {
      Object.entries(extraParams).forEach(([key, val]) => {
        if (val) query.set(key, val);
      });
    }

    if (onSearchSubmitted) {
      onSearchSubmitted();
    }

    router.push(`${targetRoute}?${query.toString()}`);
  };

  return (
    <form
      onSubmit={handleSubmit}
      className={`bg-white rounded-2xl shadow-modal border border-slate-200/90 p-6 md:p-8 ${className}`}
    >
      {/* Top Inline Validation Banner */}
      {validationError && (
        <div className="mb-4 bg-red-50 border border-red-200 rounded-xl p-3 flex items-center space-x-2.5 text-red-700 text-xs font-semibold animate-in fade-in">
          <AlertCircle className="w-4 h-4 shrink-0 text-red-600" />
          <span>{validationError}</span>
        </div>
      )}

      {/* Trip Type & Cabin Class Selector */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-slate-100">
        <div className="flex flex-wrap items-center gap-1.5 bg-slate-100/80 p-1 rounded-lg">
          <button
            type="button"
            onClick={() => setTripType(TripType.ONE_WAY)}
            className={`px-4 py-1.5 text-xs font-semibold whitespace-nowrap rounded-md transition-all ${
              tripType === TripType.ONE_WAY
                ? 'bg-white text-brand-800 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            One-Way
          </button>
          <button
            type="button"
            onClick={() => setTripType(TripType.ROUND_TRIP)}
            className={`px-4 py-1.5 text-xs font-semibold whitespace-nowrap rounded-md transition-all ${
              tripType === TripType.ROUND_TRIP
                ? 'bg-white text-brand-800 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Round-Trip
          </button>
          <button
            type="button"
            disabled
            title="Multi-City search is coming soon"
            className="px-4 py-1.5 text-xs font-semibold whitespace-nowrap rounded-md text-slate-400 cursor-not-allowed"
          >
            Multi-City (Soon)
          </button>
        </div>

        <div className="flex items-center space-x-3 text-xs font-medium text-slate-600">
          <label htmlFor="cabinSelect" className="text-slate-500">Cabin:</label>
          <select
            id="cabinSelect"
            value={cabinClass}
            onChange={(e) => setCabinClass(e.target.value as CabinClass)}
            className="bg-slate-50 border border-slate-200 rounded-md px-2.5 py-1 text-xs font-medium text-slate-800 focus:outline-none focus:ring-1 focus:ring-brand-700"
          >
            <option value={CabinClass.ECONOMY}>Economy</option>
            <option value={CabinClass.PREMIUM_ECONOMY}>Premium Economy</option>
            <option value={CabinClass.BUSINESS}>Business</option>
            <option value={CabinClass.FIRST}>First Class</option>
          </select>
        </div>
      </div>

      {/* Airport & Date Grid */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-4 py-6 items-center">
        {/* Origin Autocomplete */}
        <div className="md:col-span-3">
          <AirportAutocomplete
            id="originInput"
            label="From (Origin)"
            value={origin}
            onChange={handleOriginChange}
            disabledAirportCode={destination}
            placeholder="IATA Code (e.g. DEL)"
            icon="takeoff"
            required
          />
        </div>

        {/* Airport Swap Button (Mobile + Desktop) */}
        <div className="flex md:col-span-1 justify-center md:pt-5">
          <button
            type="button"
            onClick={handleSwapAirports}
            title="Swap Origin and Destination"
            aria-label="Swap Origin and Destination"
            className="p-2.5 rounded-full border border-slate-200 text-slate-500 hover:text-brand-700 hover:border-brand-300 hover:bg-slate-50 transition-colors"
          >
            <ArrowRightLeft className="w-4 h-4" />
          </button>
        </div>

        {/* Destination Autocomplete */}
        <div className="md:col-span-3">
          <AirportAutocomplete
            id="destInput"
            label="To (Destination)"
            value={destination}
            onChange={handleDestinationChange}
            disabledAirportCode={origin}
            placeholder="IATA Code (e.g. BOM)"
            icon="landing"
            required
          />
        </div>

        {/* Departure Date */}
        <div className={tripType === TripType.ROUND_TRIP ? 'md:col-span-2' : 'md:col-span-5'}>
          <Input
            id="depDateInput"
            type="date"
            label="Departure Date"
            value={departureDate}
            min={new Date().toISOString().split('T')[0]}
            onChange={(e) => setDepartureDate(e.target.value)}
            required
          />
        </div>

        {/* Return Date (if Round-trip) */}
        {tripType === TripType.ROUND_TRIP && (
          <div className="md:col-span-3">
            <Input
              id="retDateInput"
              type="date"
              label="Return Date"
              value={returnDate}
              onChange={(e) => setReturnDate(e.target.value)}
              min={departureDate}
              required
            />
          </div>
        )}
      </div>

      {/* Passenger Selection & Submit Action */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-6 pt-4 border-t border-slate-100">
        <div className="flex flex-wrap items-center gap-4 text-xs">
          <span className="flex items-center text-slate-500 font-medium">
            <Users className="w-4 h-4 mr-1.5 text-slate-400" />
            Passengers:
          </span>
          <div className="flex items-center space-x-1.5 bg-slate-50 px-2 py-1 rounded-md border border-slate-200">
            <label htmlFor="adultsSelect" className="text-slate-600 font-medium">Adults:</label>
            <select
              id="adultsSelect"
              name="adults"
              aria-label="Number of Adult Passengers"
              value={adults}
              onChange={(e) => {
                const nextAdults = parseInt(e.target.value, 10);
                setAdults(nextAdults);
                if (infants > nextAdults) setInfants(nextAdults);
                if (nextAdults + children > 9) setChildren(Math.max(0, 9 - nextAdults));
              }}
              className="bg-transparent font-bold text-slate-900 focus:outline-none"
            >
              {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center space-x-1.5 bg-slate-50 px-2 py-1 rounded-md border border-slate-200">
            <label htmlFor="childrenSelect" className="text-slate-600 font-medium">Children:</label>
            <select
              id="childrenSelect"
              name="children"
              aria-label="Number of Child Passengers"
              value={children}
              onChange={(e) => setChildren(parseInt(e.target.value, 10))}
              className="bg-transparent font-bold text-slate-900 focus:outline-none"
            >
              {[0, 1, 2, 3, 4, 5, 6].filter((n) => adults + n <= 9).map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center space-x-1.5 bg-slate-50 px-2 py-1 rounded-md border border-slate-200">
            <label htmlFor="infantsSelect" className="text-slate-600 font-medium">Infants:</label>
            <select
              id="infantsSelect"
              name="infants"
              aria-label="Number of Infant Passengers"
              value={infants}
              onChange={(e) => setInfants(parseInt(e.target.value, 10))}
              className="bg-transparent font-bold text-slate-900 focus:outline-none"
            >
              {[0, 1, 2, 3, 4].filter((n) => n <= adults).map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </div>
        </div>

        <Button
          type="submit"
          size="lg"
          className="w-full sm:w-auto px-8 bg-brand-700 hover:bg-brand-800 text-white font-semibold flex items-center justify-center space-x-2 shadow-sm"
        >
          <Plane className="w-4 h-4 mr-2" />
          <span>Search Flights</span>
        </Button>
      </div>
    </form>
  );
}
