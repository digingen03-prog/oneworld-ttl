'use client';

import React, { useState, useRef, useEffect } from 'react';
import { PlaneTakeoff, PlaneLanding, Check, AlertCircle } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface AirportOption {
  code: string;
  city: string;
  name: string;
  country: string;
}

export const POPULAR_AIRPORTS: AirportOption[] = [
  { code: 'DEL', city: 'New Delhi', name: 'Indira Gandhi International Airport', country: 'India' },
  { code: 'BOM', city: 'Mumbai', name: 'Chhatrapati Shivaji Maharaj International Airport', country: 'India' },
  { code: 'BLR', city: 'Bengaluru', name: 'Kempegowda International Airport', country: 'India' },
  { code: 'MAA', city: 'Chennai', name: 'Chennai International Airport', country: 'India' },
  { code: 'HYD', city: 'Hyderabad', name: 'Rajiv Gandhi International Airport', country: 'India' },
  { code: 'CCU', city: 'Kolkata', name: 'Netaji Subhash Chandra Bose International Airport', country: 'India' },
  { code: 'COK', city: 'Kochi', name: 'Cochin International Airport', country: 'India' },
  { code: 'AMD', city: 'Ahmedabad', name: 'Sardar Vallabhbhai Patel International Airport', country: 'India' },
  { code: 'GOI', city: 'Goa', name: 'Dabolim Airport', country: 'India' },
  { code: 'PNQ', city: 'Pune', name: 'Pune Airport', country: 'India' },
  { code: 'JAI', city: 'Jaipur', name: 'Jaipur International Airport', country: 'India' },
  { code: 'LKO', city: 'Lucknow', name: 'Chaudhary Charan Singh International Airport', country: 'India' },
  { code: 'DXB', city: 'Dubai', name: 'Dubai International Airport', country: 'UAE' },
  { code: 'SIN', city: 'Singapore', name: 'Singapore Changi Airport', country: 'Singapore' },
  { code: 'BKK', city: 'Bangkok', name: 'Suvarnabhumi Airport', country: 'Thailand' },
  { code: 'LHR', city: 'London', name: 'Heathrow Airport', country: 'United Kingdom' },
  { code: 'KUL', city: 'Kuala Lumpur', name: 'Kuala Lumpur International Airport', country: 'Malaysia' },
  { code: 'DOH', city: 'Doha', name: 'Hamad International Airport', country: 'Qatar' },
];

interface AirportAutocompleteProps {
  id: string;
  label: string;
  value: string;
  onChange: (code: string) => void;
  disabledAirportCode?: string;
  error?: string;
  placeholder?: string;
  required?: boolean;
  icon?: 'takeoff' | 'landing';
}

export function AirportAutocomplete({
  id,
  label,
  value,
  onChange,
  disabledAirportCode,
  error,
  placeholder = 'IATA Code (e.g. DEL)',
  required = false,
  icon = 'takeoff',
}: AirportAutocompleteProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState(value);
  const containerRef = useRef<HTMLDivElement>(null);

  // Sync internal query string when external value updates
  useEffect(() => {
    setQuery(value);
  }, [value]);

  // Close dropdown when clicking outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const normalizedDisabled = (disabledAirportCode || '').trim().toUpperCase();
  const normalizedQuery = (query || '').trim().toUpperCase();

  // Filter airport suggestions based on query
  const filteredAirports = POPULAR_AIRPORTS.filter((airport) => {
    if (!normalizedQuery) return true;
    return (
      airport.code.includes(normalizedQuery) ||
      airport.city.toUpperCase().includes(normalizedQuery) ||
      airport.name.toUpperCase().includes(normalizedQuery)
    );
  });

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const rawVal = e.target.value.toUpperCase();
    setQuery(rawVal);
    onChange(rawVal);
    setIsOpen(true);
  };

  const handleSelectAirport = (airport: AirportOption) => {
    if (airport.code === normalizedDisabled) {
      // Prevent selecting the same airport
      return;
    }
    setQuery(airport.code);
    onChange(airport.code);
    setIsOpen(false);
  };

  // Check if current value directly matches the other airport
  const isDuplicate = Boolean(
    value && normalizedDisabled && value.trim().toUpperCase() === normalizedDisabled,
  );

  const displayError = error || (isDuplicate ? 'Origin and destination airport cannot be the same' : undefined);

  return (
    <div className="w-full space-y-1.5 relative" ref={containerRef}>
      {label && (
        <label
          htmlFor={id}
          className="block text-xs font-semibold text-slate-700 tracking-wide uppercase"
        >
          {label}
        </label>
      )}

      <div className="relative">
        <div className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none text-slate-400">
          {icon === 'landing' ? (
            <PlaneLanding className="w-4 h-4" />
          ) : (
            <PlaneTakeoff className="w-4 h-4" />
          )}
        </div>
        <input
          id={id}
          type="text"
          value={query}
          onChange={handleInputChange}
          onFocus={() => setIsOpen(true)}
          placeholder={placeholder}
          maxLength={3}
          required={required}
          autoComplete="off"
          className={cn(
            'flex h-11 w-full rounded-lg border bg-white pl-9 pr-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-700 focus:border-transparent transition-all',
            displayError ? 'border-red-500 focus:ring-red-500' : 'border-slate-200',
          )}
        />
      </div>

      {displayError && (
        <p className="text-xs text-red-600 font-medium flex items-center gap-1 mt-1">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{displayError}</span>
        </p>
      )}

      {/* Autocomplete Dropdown List */}
      {isOpen && (
        <div className="absolute z-50 left-0 right-0 mt-1 max-h-60 overflow-y-auto bg-white border border-slate-200 rounded-xl shadow-xl py-1 text-xs">
          {filteredAirports.length === 0 ? (
            <div className="px-3 py-2.5 text-slate-400 text-center">
              No matching airports. Enter 3-letter IATA code.
            </div>
          ) : (
            filteredAirports.map((airport) => {
              const isDisabled = airport.code === normalizedDisabled;
              const isSelected = airport.code === (value || '').trim().toUpperCase();

              return (
                <button
                  key={airport.code}
                  type="button"
                  disabled={isDisabled}
                  onClick={() => handleSelectAirport(airport)}
                  className={cn(
                    'w-full text-left px-3 py-2 flex items-center justify-between transition-colors',
                    isSelected && 'bg-brand-50 text-brand-900 font-semibold',
                    isDisabled
                      ? 'opacity-40 cursor-not-allowed bg-slate-50 text-slate-400'
                      : 'hover:bg-slate-100 cursor-pointer text-slate-800',
                  )}
                >
                  <div className="flex items-center gap-2">
                    <span className="font-bold w-10 text-brand-700">{airport.code}</span>
                    <span className="truncate max-w-[170px] sm:max-w-[220px]">
                      {airport.city} ({airport.name})
                    </span>
                  </div>
                  {isDisabled ? (
                    <span className="text-[10px] text-red-500 font-medium bg-red-50 px-1.5 py-0.5 rounded border border-red-200">
                      Already selected
                    </span>
                  ) : isSelected ? (
                    <Check className="w-3.5 h-3.5 text-brand-700" />
                  ) : null}
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
