'use client';

import React, { useEffect, useState } from 'react';
import {
  Plane,
  X,
  User,
  CheckCircle2,
  AlertCircle,
  CreditCard,
  Wallet,
  ArrowRight,
  ShieldCheck,
  Luggage,
  Calendar,
  Building,
  RefreshCw,
  Printer,
  ChevronRight,
  ChevronLeft,
  LogIn,
  UserPlus,
  Lock,
  Eye,
  EyeOff,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { formatCurrency, formatDate } from '@/lib/utils';
import { apiClient } from '@/lib/api-client';
import { AirlineLogo, AirlineCarrierHeader } from '@/components/flights/airline-logo';
import { FlightSegmentsBreakdown } from '@/components/flights/flight-segments-breakdown';
import { DownloadEticketButton } from '@/components/bookings/download-eticket-button';
import { isEticketReady } from '@/lib/eticket-download';

interface InlineBookingModalProps {
  flight: any;
  returnFlight?: any | null;
  searchParams: {
    origin: string;
    destination: string;
    departureDate: string;
    returnDate?: string | null;
    adults: number;
    children: number;
    infants: number;
    cabinClass: string;
  };
  accountType: 'SUPER_ADMIN' | 'TRAVEL_AGENCY' | 'CORPORATE' | 'INDIVIDUAL';
  pricingContext?: 'ADMIN_DIRECT' | 'CUSTOMER';
  accountDetails?: {
    id?: string;
    name?: string;
    code?: string;
    walletBalance?: number;
    markupPercentage?: number;
  };
  onClose: () => void;
  onBookingSuccess?: (booking: any) => void;
}

export function InlineBookingModal({
  flight,
  returnFlight = null,
  searchParams,
  accountType,
  pricingContext,
  accountDetails,
  onClose,
  onBookingSuccess,
}: InlineBookingModalProps) {
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Contact Info State
  const [contact, setContact] = useState({
    email: '',
    countryCode: '+91',
    phone: '',
  });

  // Passenger Array State
  const adultsCount = Math.max(1, Number(searchParams.adults) || 1);
  const childrenCount = Number(searchParams.children) || 0;
  const infantsCount = Number(searchParams.infants) || 0;

  const [passengers, setPassengers] = useState<any[]>(() => {
    const list: any[] = [];
    for (let i = 0; i < adultsCount; i++) {
      list.push({
        type: 'ADULT',
        title: i === 0 ? 'MR' : 'MS',
        firstName: '',
        lastName: '',
        gender: i === 0 ? 'MALE' : 'FEMALE',
        dateOfBirth: '1990-01-01',
      });
    }
    for (let i = 0; i < childrenCount; i++) {
      list.push({
        type: 'CHILD',
        title: 'MSTR',
        firstName: '',
        lastName: '',
        gender: 'MALE',
        dateOfBirth: '2016-06-01',
      });
    }
    for (let i = 0; i < infantsCount; i++) {
      list.push({
        type: 'INFANT',
        title: 'MSTR',
        firstName: '',
        lastName: '',
        gender: 'MALE',
        dateOfBirth: '2025-06-01',
        associatedAdultIndex: 0,
      });
    }
    return list;
  });

  // Settlement Selection State
  const defaultMethod = accountType === 'INDIVIDUAL' ? 'ONLINE_GATEWAY' : 'BUSINESS_WALLET';
  const [paymentMethod, setPaymentMethod] = useState<'BUSINESS_WALLET' | 'ONLINE_GATEWAY'>(defaultMethod);

  // Confirmed booking state
  const [issuedBooking, setIssuedBooking] = useState<any>(null);

  // Authentication state (enforces sign-in / sign-up before settlement for guest users)
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  const [signedInUser, setSignedInUser] = useState<any>(null);
  const [effectiveAccountType, setEffectiveAccountType] = useState(accountType);
  const [effectiveAccountDetails, setEffectiveAccountDetails] = useState(accountDetails);
  const [authTab, setAuthTab] = useState<'LOGIN' | 'SIGNUP'>('LOGIN');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authFirstName, setAuthFirstName] = useState('');
  const [authLastName, setAuthLastName] = useState('');
  const [authPhone, setAuthPhone] = useState('');
  const [showAuthPassword, setShowAuthPassword] = useState(false);
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    const syncAuth = () => {
      try {
        const token = localStorage.getItem('oneworld_access_token');
        const rawUser = localStorage.getItem('oneworld_user');
        if (token) {
          setIsAuthenticated(true);
          if (rawUser) {
            const parsedUser = JSON.parse(rawUser);
            setSignedInUser(parsedUser);
          }
        } else {
          setIsAuthenticated(false);
          setSignedInUser(null);
        }
      } catch {
        setIsAuthenticated(false);
        setSignedInUser(null);
      }
    };

    syncAuth();
    window.addEventListener('storage', syncAuth);
    window.addEventListener('oneworld-auth-changed', syncAuth);
    return () => {
      window.removeEventListener('storage', syncAuth);
      window.removeEventListener('oneworld-auth-changed', syncAuth);
    };
  }, []);

  // Pre-fill inline login/signup form from passenger contact details when entering Step 3
  useEffect(() => {
    if (step === 3 && !isAuthenticated) {
      if (!authEmail && contact.email) setAuthEmail(contact.email.trim());
      if (!authPhone && contact.phone) setAuthPhone(contact.phone.trim());
      if (!authFirstName && passengers[0]?.firstName) {
        setAuthFirstName(passengers[0].firstName.trim());
      }
      if (!authLastName && passengers[0]?.lastName) {
        setAuthLastName(passengers[0].lastName.trim());
      }
    }
  }, [step, isAuthenticated, contact.email, contact.phone, passengers, authEmail, authPhone, authFirstName, authLastName]);

  const handleModalLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthSubmitting(true);
    try {
      const response: any = await apiClient.post('/auth/login', {
        email: authEmail.trim().toLowerCase(),
        password: authPassword,
      });
      const data = response?.data || response;
      if (!data?.accessToken) {
        throw new Error('Authentication failed. No access token received.');
      }
      localStorage.setItem('oneworld_access_token', data.accessToken);
      if (data.refreshToken) {
        localStorage.setItem('oneworld_refresh_token', data.refreshToken);
      }
      if (data.user) {
        localStorage.setItem('oneworld_user', JSON.stringify(data.user));
        setSignedInUser(data.user);
        const resolvedType =
          data.user.role === 'SUPER_ADMIN'
            ? 'SUPER_ADMIN'
            : data.user.businessAccountType || 'INDIVIDUAL';
        setEffectiveAccountType(resolvedType);
        if (resolvedType === 'TRAVEL_AGENCY' || resolvedType === 'CORPORATE') {
          try {
            const walletRes: any = await apiClient.get('/business-wallet');
            const walletData = walletRes?.data || walletRes;
            setEffectiveAccountDetails({
              id: data.user.businessAccountId,
              name: data.user.businessAccountName,
              walletBalance: Number(
                walletData?.wallet?.availableBalance ?? walletData?.balance ?? 0,
              ),
            });
            setPaymentMethod('BUSINESS_WALLET');
          } catch {
            setPaymentMethod('ONLINE_GATEWAY');
          }
        } else {
          setPaymentMethod('ONLINE_GATEWAY');
        }
      }
      setIsAuthenticated(true);
      setAuthPassword('');
      window.dispatchEvent(new Event('oneworld-auth-changed'));
    } catch (err: any) {
      setAuthError(err?.message || 'Invalid email or password.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleModalSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthSubmitting(true);
    try {
      const response: any = await apiClient.post('/auth/register', {
        firstName: authFirstName.trim(),
        lastName: authLastName.trim(),
        email: authEmail.trim().toLowerCase(),
        phone: normalizePhoneDigits(authPhone || contact.phone),
        password: authPassword,
      });
      const data = response?.data || response;
      if (!data?.accessToken) {
        throw new Error('Account registration succeeded, please sign in.');
      }
      localStorage.setItem('oneworld_access_token', data.accessToken);
      if (data.refreshToken) {
        localStorage.setItem('oneworld_refresh_token', data.refreshToken);
      }
      if (data.user) {
        localStorage.setItem('oneworld_user', JSON.stringify(data.user));
        setSignedInUser(data.user);
      }
      setEffectiveAccountType('INDIVIDUAL');
      setPaymentMethod('ONLINE_GATEWAY');
      setIsAuthenticated(true);
      setAuthPassword('');
      window.dispatchEvent(new Event('oneworld-auth-changed'));
    } catch (err: any) {
      setAuthError(err?.message || 'Sign up failed. Please check your details.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const updatePassenger = (index: number, field: string, val: string) => {
    setPassengers((prev) => {
      const copy = [...prev];
      const next = { ...copy[index], [field]: val };
      if (field === 'title') {
        next.gender = val === 'MS' || val === 'MRS' || val === 'MISS' ? 'FEMALE' : 'MALE';
      }
      copy[index] = next;
      return copy;
    });
  };

  const normalizePhoneDigits = (raw: string) => {
    const digits = raw.replace(/\D/g, '');
    if (digits.length > 10 && digits.startsWith('91')) {
      return digits.slice(2);
    }
    return digits;
  };

  const validateStep2 = () => {
    setError(null);
    const emailTrimmed = contact.email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailTrimmed)) {
      setError('Please provide a valid contact email address.');
      return false;
    }
    const phoneDigits = normalizePhoneDigits(contact.phone);
    if (phoneDigits.length < 8 || phoneDigits.length > 15) {
      setError('Please provide an 8 to 15 digit mobile number (digits only, without spaces).');
      return false;
    }
    for (let i = 0; i < passengers.length; i++) {
      const p = passengers[i];
      const fn = p.firstName.trim();
      const ln = p.lastName.trim();
      if (fn.length < 2 || ln.length < 2) {
        setError(`First and Last Name must each be at least 2 characters for Traveler #${i + 1}.`);
        return false;
      }
      if (!/^[a-zA-Z\s]+$/.test(fn) || !/^[a-zA-Z\s]+$/.test(ln)) {
        setError(`Traveler #${i + 1} names may contain alphabetic letters and spaces only.`);
        return false;
      }
    }
    return true;
  };

  const [liveQuote, setLiveQuote] = useState<any>(null);
  const [quotingFare, setQuotingFare] = useState<boolean>(false);
  const [priceChangeAccepted, setPriceChangeAccepted] = useState<boolean>(false);

  useEffect(() => {
    let cancelled = false;
    if (!flight?.traceId || !flight?.resultIndex) return;
    setQuotingFare(true);
    const quoteUrl = effectiveAccountDetails?.id
      ? `/flights/fare-quote?businessAccountId=${effectiveAccountDetails.id}`
      : '/flights/fare-quote';
    apiClient
      .post(quoteUrl, {
        traceId: flight.traceId,
        resultIndex: flight.resultIndex,
        ...(returnFlight?.resultIndex ? { returnResultIndex: returnFlight.resultIndex } : {}),
      })
      .then((res: any) => {
        if (!cancelled) {
          const quoteData = res?.data || res;
          setLiveQuote(quoteData);
          setPriceChangeAccepted(!quoteData?.isPriceChanged);
        }
      })
      .catch((err: any) => {
        if (!cancelled) {
          console.warn('Inline FareQuote notice:', err?.message || err);
        }
      })
      .finally(() => {
        if (!cancelled) setQuotingFare(false);
      });
    return () => {
      cancelled = true;
    };
  }, [flight?.traceId, flight?.resultIndex, returnFlight?.resultIndex, effectiveAccountDetails?.id]);

  // Execute Booking & Settlement
  const handleFinalBooking = async () => {
    if (!localStorage.getItem('oneworld_access_token')) {
      setIsAuthenticated(false);
      setError('Please sign in or create an account to confirm your flight booking.');
      return;
    }
    if (!validateStep2()) {
      setStep(2);
      return;
    }
    if (liveQuote?.isPriceChanged && !priceChangeAccepted) {
      setError('The airline updated the fare during verification. Please accept the updated fare before confirming.');
      return;
    }
    setSubmitting(true);
    setError(null);

    try {
      const round2 = (v: number) => Math.round((Number(v) || 0) * 100) / 100;
      const combinedSegments = [
        ...(Array.isArray(flight.segments)
          ? flight.segments.map((seg: any) => ({
              ...seg,
              tripIndicator: seg.tripIndicator === 2 ? 2 : 1,
            }))
          : []),
        ...(Array.isArray(returnFlight?.segments)
          ? returnFlight.segments.map((seg: any) => ({
              ...seg,
              tripIndicator: 2,
            }))
          : []),
      ];

      const totalSelling =
        liveQuote?.fare?.totalSellingPrice ??
        round2(
          Number(flight.fare?.totalSellingPrice || 0) +
            Number(returnFlight?.fare?.totalSellingPrice || 0),
        );
      const taxes =
        liveQuote?.fare?.taxes ??
        round2(Number(flight.fare?.taxes || 0) + Number(returnFlight?.fare?.taxes || 0));
      const providerBase =
        liveQuote?.fare?.providerBase ??
        liveQuote?.fare?.customerBaseFare ??
        round2(
          Number(flight.fare?.providerBase ?? flight.fare?.customerBaseFare ?? 0) +
            Number(returnFlight?.fare?.providerBase ?? returnFlight?.fare?.customerBaseFare ?? 0),
        ) ??
        Math.max(0, round2(Number(totalSelling || 0) - Number(taxes || 0)));

      // 1. Create persistent booking draft
      const draftPayload = {
        traceId: flight.traceId,
        resultIndex: liveQuote?.resultIndex || flight.resultIndex,
        ...(returnFlight?.resultIndex
          ? { returnResultIndex: liveQuote?.returnResultIndex || returnFlight.resultIndex }
          : {}),
        contact: {
          email: contact.email.trim(),
          countryCode: contact.countryCode,
          phone: normalizePhoneDigits(contact.phone),
        },
        passengers: passengers.map((p, idx) => ({
          type: p.type,
          title: p.title,
          firstName: p.firstName.trim(),
          lastName: p.lastName.trim(),
          gender: p.gender,
          dateOfBirth: p.dateOfBirth,
          isLead: idx === 0,
          associatedAdultIndex:
            p.type === 'INFANT' ? Number(p.associatedAdultIndex ?? 0) : undefined,
        })),
        ssrSelections: [],
        paymentMethod: paymentMethod,
        flightDetails: {
          airlineCode: flight.airlineCode,
          airlineName: flight.airlineName,
          flightNumber: flight.flightNumber,
          isLcc: flight.isLcc ?? true,
          ...(returnFlight
            ? {
                returnIsLcc: returnFlight.isLcc ?? true,
                returnAirlineCode: returnFlight.airlineCode,
                returnAirlineName: returnFlight.airlineName,
                returnFlightNumber: returnFlight.flightNumber,
              }
            : {}),
          origin: (flight.departure?.airport || searchParams.origin || 'DEL').slice(0, 3).toUpperCase(),
          destination: (flight.arrival?.airport || searchParams.destination || 'BOM').slice(0, 3).toUpperCase(),
          departureDate: searchParams.departureDate,
          returnDate: searchParams.returnDate || undefined,
          totalAmount: Number(totalSelling),
          baseFare: Number(providerBase),
          taxes: Number(taxes),
          currency: liveQuote?.fare?.currency || flight.fare?.currency || 'INR',
          segments:
            combinedSegments.length > 0
              ? combinedSegments.map((seg: any) => ({
                  tripIndicator: seg.tripIndicator === 2 ? 2 : 1,
                  airlineCode: seg.airlineCode || flight.airlineCode,
                  airlineName: seg.airlineName || flight.airlineName,
                  flightNumber: seg.flightNumber || flight.flightNumber,
                  craft: seg.craft || undefined,
                  originAirport: (seg.originAirport || seg.origin || flight.departure?.airport || 'DEL').slice(0, 3).toUpperCase(),
                  originTerminal: seg.originTerminal || undefined,
                  destinationAirport: (seg.destinationAirport || seg.destination || flight.arrival?.airport || 'BOM').slice(0, 3).toUpperCase(),
                  destinationTerminal: seg.destinationTerminal || undefined,
                  departureTime: seg.departureTime || undefined,
                  arrivalTime: seg.arrivalTime || undefined,
                  durationMinutes:
                    typeof seg.durationMinutes === 'number' && seg.durationMinutes > 0
                      ? Math.round(seg.durationMinutes)
                      : undefined,
                  baggageAllowance: seg.baggageAllowance || flight.baggage || undefined,
                  cabinBaggage: seg.cabinBaggage || flight.cabinBaggage || undefined,
                }))
              : undefined,
        },
      };

      const queryUrl = effectiveAccountDetails?.id
        ? `/bookings/draft?businessAccountId=${effectiveAccountDetails.id}`
        : pricingContext === 'CUSTOMER'
          ? '/bookings/draft?pricingContext=CUSTOMER'
          : '/bookings/draft';

      const draftRes: any = await apiClient.post(queryUrl, draftPayload);
      const draftData = draftRes?.data || draftRes;
      const bookingReference = draftData?.bookingReference || draftData?.booking?.bookingReference;

      if (!bookingReference) {
        throw new Error('Failed to generate booking reservation reference.');
      }

      // 2. Finalize & Issue E-Ticket via provider settlement
      const confirmRes: any = await apiClient.post('/bookings/confirm', {
        bookingReference,
        paymentMethod,
        agreeTerms: true,
        paymentDetails: {
          gatewayPaymentId: paymentMethod === 'BUSINESS_WALLET' ? `LEDGER-WLT-${Date.now()}` : `PG-TXN-${Date.now()}`,
        },
      });

      const confirmed = confirmRes?.data || confirmRes;
      const bookingSummary = confirmed?.booking || confirmed;
      setIssuedBooking(
        bookingSummary?.bookingReference
          ? bookingSummary
          : { ...draftData, ...(bookingSummary || {}) },
      );
      setStep(4);
      window.dispatchEvent(new Event('oneworld-wallet-updated'));
      if (onBookingSuccess) onBookingSuccess(confirmed);
    } catch (err: any) {
      console.error('Inline booking execution failed', err);
      setError(err?.message || 'Ticketing execution encountered an issue. Please verify wallet balance.');
    } finally {
      setSubmitting(false);
    }
  };

  const round2 = (v: number) => Math.round((Number(v) || 0) * 100) / 100;
  const activeReturnLeg = returnFlight || flight?.returnLeg || null;
  const isRoundTrip = Boolean(activeReturnLeg);
  const displaySegments =
    Array.isArray(liveQuote?.segments) && liveQuote.segments.length > 0
      ? liveQuote.segments
      : [
          ...(Array.isArray(flight.segments) ? flight.segments : []),
          ...(Array.isArray(returnFlight?.segments)
            ? returnFlight.segments.map((s: any) => ({ ...s, tripIndicator: 2 }))
            : []),
        ];
  const combinedProviderBase =
    liveQuote?.fare?.providerBase ??
    round2(
      Number(flight.fare?.providerBase ?? flight.fare?.customerBaseFare ?? 0) +
        Number(returnFlight?.fare?.providerBase ?? returnFlight?.fare?.customerBaseFare ?? 0),
    );
  const combinedTaxes =
    liveQuote?.fare?.taxes ??
    round2(Number(flight.fare?.taxes || 0) + Number(returnFlight?.fare?.taxes || 0));
  const combinedMarkup =
    liveQuote?.fare?.markup ??
    round2(Number(flight.fare?.markup || 0) + Number(returnFlight?.fare?.markup || 0));
  const totalAmount =
    liveQuote?.fare?.totalSellingPrice ??
    round2(
      Number(flight.fare?.totalSellingPrice || 0) +
        Number(returnFlight?.fare?.totalSellingPrice || 0),
    );
  const availableWallet = effectiveAccountDetails?.walletBalance ?? 0;
  const hasSufficientWallet = availableWallet >= totalAmount;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6 overflow-y-auto">
      <div className="bg-white rounded-2xl max-w-5xl w-full border border-slate-200 shadow-2xl overflow-hidden flex flex-col my-auto max-h-[94vh]">
        {/* Header Bar */}
        <div className="bg-slate-900 text-white p-4 sm:p-5 flex items-center justify-between border-b border-slate-800">
          <div className="flex items-center space-x-3 min-w-0">
            <AirlineCarrierHeader
              airlineCode={flight.airlineCode}
              airlineName={flight.airlineName}
              flightNumber={flight.flightNumber}
              segments={displaySegments}
              size="sm"
              showCraft={false}
              dark
            />
            <div className="hidden sm:block border-l border-slate-700 pl-3">
              <div className="text-[11px] bg-slate-800 border border-slate-700 px-1.5 py-0.5 rounded text-slate-300 font-mono inline-block">
                {searchParams.origin} {isRoundTrip ? '⇄' : '→'} {searchParams.destination}
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                {searchParams.departureDate}
                {isRoundTrip && searchParams.returnDate ? ` → ${searchParams.returnDate}` : ''} •{' '}
                {adultsCount + childrenCount + infantsCount} Traveler(s)
              </div>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Progress Step Indicator */}
        <div className="bg-slate-50 border-b border-slate-200 px-6 py-3 flex items-center justify-between text-xs overflow-x-auto gap-2">
          {[
            { id: 1, label: 'Flight & Fare' },
            { id: 2, label: 'Passengers' },
            { id: 3, label: 'Settlement' },
            { id: 4, label: 'E-Ticket' },
          ].map((item, idx) => {
            const isActive = step === item.id;
            const isDone = step > item.id || (step === 4 && item.id === 4);
            return (
              <React.Fragment key={item.id}>
                {idx > 0 && <ChevronRight className="w-3.5 h-3.5 text-slate-300 shrink-0" />}
                <div
                  className={`flex items-center space-x-2 shrink-0 ${
                    isActive
                      ? item.id === 4
                        ? 'text-emerald-700 font-bold'
                        : 'text-brand-700 font-bold'
                      : isDone
                      ? 'text-emerald-700 font-semibold'
                      : 'text-slate-500 font-medium'
                  }`}
                >
                  <span
                    className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-bold ${
                      isActive
                        ? item.id === 4
                          ? 'bg-emerald-600 text-white'
                          : 'bg-brand-600 text-white'
                        : isDone
                        ? 'bg-emerald-100 text-emerald-700 border border-emerald-200'
                        : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    {item.id}
                  </span>
                  <span>{item.label}</span>
                </div>
              </React.Fragment>
            );
          })}
        </div>

        {/* Content Body */}
        <div className="p-5 sm:p-6 overflow-y-auto flex-1 space-y-5">
          {error && (
            <div className="bg-rose-50 border border-rose-200 rounded-xl p-3 flex items-start space-x-2 text-xs text-rose-700">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-600 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* STEP 1: Flight & Fare Review (Single-View 2-Column Layout) */}
          {step === 1 && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
              <div className="lg:col-span-7 bg-slate-50 border border-slate-200 rounded-xl p-5 flex flex-col justify-between space-y-4">
                <div className="flex items-center justify-between pb-2.5 border-b border-slate-200">
                  <span className="text-xs font-bold text-slate-700 uppercase tracking-wide">
                    {isRoundTrip ? 'Round-Trip Itinerary' : 'Itinerary Routing'}
                  </span>
                  <Badge variant="outline" className="text-[11px] bg-white font-semibold">
                    {quotingFare ? 'Verifying Fare...' : flight.stops === 0 ? 'Non-Stop' : `${flight.stops} Stop(s)`}
                  </Badge>
                </div>

                {/* Outbound Leg */}
                <div className="space-y-1.5">
                  {isRoundTrip && (
                    <div className="text-[10px] font-bold uppercase tracking-wider text-brand-700">
                      Outbound · {searchParams.departureDate} · {flight.airlineName} ({flight.flightNumber})
                    </div>
                  )}
                  <div className="flex items-center justify-between text-xs py-1">
                    <div>
                      <div className="font-black text-xl text-slate-900">{flight.departure.airport}</div>
                      <div className="text-slate-500 font-medium">{flight.departure.time.split('T')[1]?.slice(0, 5) || '06:00'}</div>
                    </div>
                    <div className="text-center text-slate-400 text-[11px]">
                      <div className="font-semibold text-slate-600">{Math.floor(flight.durationMinutes / 60)}h {flight.durationMinutes % 60}m</div>
                      <div className="w-28 sm:w-36 h-0.5 bg-slate-300 my-1.5 mx-auto"></div>
                      <div>{flight.stops === 0 ? 'Direct Flight' : `${flight.stops} Stop(s)`}</div>
                    </div>
                    <div className="text-right">
                      <div className="font-black text-xl text-slate-900">{flight.arrival.airport}</div>
                      <div className="text-slate-500 font-medium">{flight.arrival.time.split('T')[1]?.slice(0, 5) || '08:15'}</div>
                    </div>
                  </div>
                </div>

                {/* Return Leg (if round-trip) */}
                {activeReturnLeg && (
                  <div className="space-y-1.5 pt-3 border-t border-dashed border-slate-300">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">
                      Return · {searchParams.returnDate || ''} · {activeReturnLeg.airlineName} ({activeReturnLeg.flightNumber})
                    </div>
                    <div className="flex items-center justify-between text-xs py-1">
                      <div>
                        <div className="font-black text-xl text-slate-900">{activeReturnLeg.departure.airport}</div>
                        <div className="text-slate-500 font-medium">{activeReturnLeg.departure.time.split('T')[1]?.slice(0, 5) || '--:--'}</div>
                      </div>
                      <div className="text-center text-slate-400 text-[11px]">
                        <div className="font-semibold text-slate-600">{Math.floor(activeReturnLeg.durationMinutes / 60)}h {activeReturnLeg.durationMinutes % 60}m</div>
                        <div className="w-28 sm:w-36 h-0.5 bg-slate-300 my-1.5 mx-auto"></div>
                        <div>{activeReturnLeg.stops === 0 ? 'Direct Flight' : `${activeReturnLeg.stops} Stop(s)`}</div>
                      </div>
                      <div className="text-right">
                        <div className="font-black text-xl text-slate-900">{activeReturnLeg.arrival.airport}</div>
                        <div className="text-slate-500 font-medium">{activeReturnLeg.arrival.time.split('T')[1]?.slice(0, 5) || '--:--'}</div>
                      </div>
                    </div>
                  </div>
                )}

                {displaySegments.length > 0 && (
                  <FlightSegmentsBreakdown segments={displaySegments} compact className="bg-white" />
                )}

                <div className="flex items-center justify-between pt-3 border-t border-slate-200 text-xs text-slate-500">
                  <span className="flex items-center space-x-1.5">
                    <Luggage className="w-3.5 h-3.5 text-slate-400" />
                    <span>Check-in: {flight.segments?.[0]?.baggageAllowance || '15 Kg'} | Cabin: {flight.segments?.[0]?.cabinBaggage || '7 Kg'}</span>
                  </span>
                  <span className="font-medium">{flight.refundable ? 'Refundable with fee' : 'Non-Refundable'}</span>
                </div>
              </div>

              {/* Price Breakdown */}
              <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between space-y-4 text-xs">
                <div className="space-y-3">
                  <div className="font-bold text-sm text-slate-900 pb-2.5 border-b border-slate-100 flex items-center justify-between">
                    <span>Fare & Financial Matrix</span>
                    <Badge variant="outline" className="text-[10px] bg-brand-50 text-brand-700 border-brand-200">
                      {adultsCount + childrenCount + infantsCount} Traveler(s)
                    </Badge>
                  </div>
                  {returnFlight && (
                    <div className="bg-slate-50 rounded-lg p-2.5 space-y-1 border border-slate-200/80 text-[11px]">
                      <div className="flex justify-between text-slate-600">
                        <span>Outbound ({flight.flightNumber}):</span>
                        <span className="font-mono font-semibold">{formatCurrency(flight.fare.totalSellingPrice)}</span>
                      </div>
                      <div className="flex justify-between text-slate-600">
                        <span>Return ({returnFlight.flightNumber}):</span>
                        <span className="font-mono font-semibold">{formatCurrency(returnFlight.fare.totalSellingPrice)}</span>
                      </div>
                    </div>
                  )}
                  {effectiveAccountType === 'SUPER_ADMIN' ? (
                    <>
                      <div className="flex justify-between text-slate-600">
                        <span>Provider Base Fare:</span>
                        <span className="font-mono font-semibold">{formatCurrency(combinedProviderBase)}</span>
                      </div>
                      <div className="flex justify-between text-slate-600">
                        <span>Taxes &amp; Airport Surcharges:</span>
                        <span className="font-mono font-semibold">{formatCurrency(combinedTaxes)}</span>
                      </div>
                      {Number(combinedMarkup || 0) > 0 ? (
                        <div className="flex justify-between text-emerald-600 font-semibold">
                          <span>Configured Markup (Gross Profit):</span>
                          <span className="font-mono">+{formatCurrency(combinedMarkup)}</span>
                        </div>
                      ) : (
                        <div className="flex justify-between text-emerald-700 font-semibold">
                          <span>Admin Direct Pricing:</span>
                          <span className="font-mono">0% Markup (Original Fare)</span>
                        </div>
                      )}
                    </>
                  ) : (
                    <>
                      <div className="flex justify-between text-slate-600">
                        <span>Airfare (Base &amp; Fare Charges):</span>
                        <span className="font-mono font-semibold">
                          {formatCurrency(
                            Math.max(0, round2(Number(totalAmount || 0) - Number(combinedTaxes || 0))),
                          )}
                        </span>
                      </div>
                      <div className="flex justify-between text-slate-600">
                        <span>Taxes &amp; Airport Surcharges:</span>
                        <span className="font-mono font-semibold">{formatCurrency(combinedTaxes)}</span>
                      </div>
                    </>
                  )}
                  {accountDetails?.name && (
                    <div className="flex justify-between text-slate-500 pt-1">
                      <span>Account:</span>
                      <span className="font-semibold text-slate-800">{accountDetails.name}</span>
                    </div>
                  )}
                </div>

                <div className="pt-3 border-t border-slate-200 flex justify-between items-baseline text-sm font-bold text-slate-900">
                  <span>Total Payable:</span>
                  <span className="text-2xl font-black text-brand-800 font-mono">
                    {formatCurrency(totalAmount)}
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* STEP 2: Passenger & Contact Entry */}
          {step === 2 && (
            <div className="space-y-4">
              {/* Contact Information */}
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
                <div className="font-bold text-xs text-slate-800">Booking Contact Person</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Input
                    label="Email Address *"
                    type="email"
                    placeholder="contact@example.com"
                    value={contact.email}
                    onChange={(e) => setContact({ ...contact, email: e.target.value })}
                  />
                  <Input
                    label="Mobile Phone *"
                    type="tel"
                    placeholder="9876543210"
                    value={contact.phone}
                    onChange={(e) => setContact({ ...contact, phone: e.target.value })}
                  />
                </div>
              </div>

              {/* Passengers Form */}
              <div className="space-y-3">
                <div className="font-bold text-xs text-slate-800">Passenger Records</div>
                {passengers.map((pax, idx) => (
                  <div key={idx} className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between text-xs font-bold text-slate-700">
                      <span>Traveler #{idx + 1} ({pax.type})</span>
                      <span className="text-[10px] text-slate-400 uppercase font-mono">{pax.type === 'ADULT' ? 'Age 12+' : pax.type === 'CHILD' ? 'Age 2-11' : 'Infant <2'}</span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                      <div className="sm:col-span-2">
                        <label className="text-[11px] text-slate-500 font-semibold block mb-1">Title</label>
                        <select
                          value={pax.title}
                          onChange={(e) => updatePassenger(idx, 'title', e.target.value)}
                          className="w-full h-11 rounded-lg border border-slate-200 px-2 text-xs bg-white"
                        >
                          {pax.type === 'ADULT' ? (
                            <>
                              <option value="MR">Mr.</option>
                              <option value="MS">Ms.</option>
                              <option value="MRS">Mrs.</option>
                            </>
                          ) : (
                            <>
                              <option value="MSTR">Mstr.</option>
                              <option value="MISS">Miss</option>
                            </>
                          )}
                        </select>
                      </div>

                      <div className="sm:col-span-5">
                        <Input
                          label="First Name *"
                          placeholder="First / Given name"
                          value={pax.firstName}
                          onChange={(e) => updatePassenger(idx, 'firstName', e.target.value)}
                        />
                      </div>

                      <div className="sm:col-span-5">
                        <Input
                          label="Last Name *"
                          placeholder="Surname"
                          value={pax.lastName}
                          onChange={(e) => updatePassenger(idx, 'lastName', e.target.value)}
                        />
                      </div>

                      <div className="sm:col-span-6">
                        <label className="text-[11px] text-slate-500 font-semibold block mb-1">Gender *</label>
                        <select
                          value={pax.gender}
                          onChange={(e) => updatePassenger(idx, 'gender', e.target.value)}
                          className="w-full h-11 rounded-lg border border-slate-200 px-3 text-xs bg-white"
                        >
                          <option value="MALE">Male</option>
                          <option value="FEMALE">Female</option>
                        </select>
                      </div>

                      <div className="sm:col-span-6">
                        <Input
                          type="date"
                          label="Date of Birth *"
                          max={new Date().toISOString().split('T')[0]}
                          value={pax.dateOfBirth}
                          onChange={(e) => updatePassenger(idx, 'dateOfBirth', e.target.value)}
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* STEP 3: Sign In / Sign Up Gate + Settlement & Execution */}
          {step === 3 && !isAuthenticated && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
              <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4 text-xs shadow-xs">
                <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                      <Lock className="w-4 h-4 text-brand-700" />
                      Sign In or Create Account to Complete Booking
                    </h3>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Your selected flight and passenger details are saved. Sign in or sign up to confirm your ticket and access your E-Ticket PDF anytime.
                    </p>
                  </div>
                </div>

                {/* Login / Sign Up Tabs */}
                <div className="grid grid-cols-2 gap-1.5 bg-slate-100 p-1 rounded-xl">
                  <button
                    type="button"
                    onClick={() => {
                      setAuthTab('LOGIN');
                      setAuthError(null);
                    }}
                    className={`py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                      authTab === 'LOGIN'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-500 hover:text-slate-700'
                    }`}
                  >
                    <LogIn className="w-3.5 h-3.5" />
                    Sign In
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAuthTab('SIGNUP');
                      setAuthError(null);
                    }}
                    className={`py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                      authTab === 'SIGNUP'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-500 hover:text-slate-700'
                    }`}
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    Sign Up
                  </button>
                </div>

                {authError && (
                  <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{authError}</span>
                  </div>
                )}

                {authTab === 'LOGIN' ? (
                  <form onSubmit={handleModalLogin} className="space-y-3">
                    <Input
                      label="Email Address *"
                      type="email"
                      placeholder="you@example.com"
                      value={authEmail}
                      onChange={(e) => setAuthEmail(e.target.value)}
                      required
                    />
                    <div className="space-y-1">
                      <label className="block text-xs font-semibold text-slate-700">
                        Password *
                      </label>
                      <div className="relative">
                        <input
                          type={showAuthPassword ? 'text' : 'password'}
                          value={authPassword}
                          onChange={(e) => setAuthPassword(e.target.value)}
                          placeholder="Enter your password"
                          className="w-full h-10 rounded-lg border border-slate-300 px-3 pr-10 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-600"
                          required
                        />
                        <button
                          type="button"
                          onClick={() => setShowAuthPassword((v) => !v)}
                          className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600"
                          aria-label="Toggle password visibility"
                        >
                          {showAuthPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>
                    <Button
                      type="submit"
                      disabled={authSubmitting}
                      className="w-full bg-brand-600 hover:bg-brand-700 text-white font-bold text-xs py-2.5"
                    >
                      {authSubmitting ? 'Signing In...' : 'Sign In & Continue to Payment'}
                    </Button>
                  </form>
                ) : (
                  <form onSubmit={handleModalSignUp} className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <Input
                        label="First Name *"
                        placeholder="First name"
                        value={authFirstName}
                        onChange={(e) => setAuthFirstName(e.target.value)}
                        required
                      />
                      <Input
                        label="Last Name *"
                        placeholder="Last name"
                        value={authLastName}
                        onChange={(e) => setAuthLastName(e.target.value)}
                        required
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <Input
                        label="Email Address *"
                        type="email"
                        placeholder="you@example.com"
                        value={authEmail}
                        onChange={(e) => setAuthEmail(e.target.value)}
                        required
                      />
                      <Input
                        label="Mobile Number *"
                        type="tel"
                        placeholder="9876543210"
                        value={authPhone}
                        onChange={(e) => setAuthPhone(e.target.value)}
                        required
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-xs font-semibold text-slate-700">
                        Create Password *
                      </label>
                      <div className="relative">
                        <input
                          type={showAuthPassword ? 'text' : 'password'}
                          value={authPassword}
                          onChange={(e) => setAuthPassword(e.target.value)}
                          placeholder="Min 10 chars (A-Z, a-z, 0-9, symbol)"
                          className="w-full h-10 rounded-lg border border-slate-300 px-3 pr-10 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-600"
                          required
                        />
                        <button
                          type="button"
                          onClick={() => setShowAuthPassword((v) => !v)}
                          className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600"
                          aria-label="Toggle password visibility"
                        >
                          {showAuthPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                      <p className="text-[11px] text-slate-400">
                        Use 10+ characters with uppercase, lowercase, number, and special character.
                      </p>
                    </div>
                    <Button
                      type="submit"
                      disabled={authSubmitting}
                      className="w-full bg-brand-600 hover:bg-brand-700 text-white font-bold text-xs py-2.5"
                    >
                      {authSubmitting ? 'Creating Account...' : 'Create Account & Continue to Payment'}
                    </Button>
                  </form>
                )}
              </div>

              {/* Final Summary Card */}
              <div className="lg:col-span-5 bg-slate-900 text-white rounded-xl p-5 flex flex-col justify-between space-y-4">
                <div className="space-y-2">
                  <div className="text-xs text-slate-400 uppercase tracking-wide font-semibold">
                    Saved Flight Summary
                  </div>
                  <div className="text-xs text-slate-200 font-semibold">
                    {flight.airlineName} ({flight.flightNumber}) · {searchParams.origin} → {searchParams.destination}
                  </div>
                  <div className="text-xs text-slate-400">
                    Lead Traveler: {passengers[0]?.firstName} {passengers[0]?.lastName}
                  </div>
                  <div className="text-xs text-slate-400">
                    Passengers: {passengers.length} · Instant PNR Issuance
                  </div>
                </div>
                <div className="pt-3 border-t border-slate-800">
                  <div className="text-xs text-slate-400">Total Payable</div>
                  <div className="text-2xl font-black text-emerald-400 font-mono mt-0.5">
                    {formatCurrency(totalAmount)}
                  </div>
                </div>
              </div>
            </div>
          )}

          {step === 3 && isAuthenticated && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
              <div className="lg:col-span-7 bg-slate-50 border border-slate-200 rounded-xl p-5 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-bold text-sm text-slate-800">Select Settlement Method</div>
                  {signedInUser?.email && (
                    <Badge className="bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px]">
                      Signed in as {signedInUser.email}
                    </Badge>
                  )}
                </div>

                {effectiveAccountType !== 'INDIVIDUAL' && (
                  <label className="flex items-start space-x-3 p-3.5 rounded-xl border border-emerald-200 bg-emerald-50/40 cursor-pointer hover:bg-emerald-50 transition-colors">
                    <input
                      type="radio"
                      name="modal_payment_method"
                      value="BUSINESS_WALLET"
                      checked={paymentMethod === 'BUSINESS_WALLET'}
                      onChange={() => setPaymentMethod('BUSINESS_WALLET')}
                      className="mt-0.5 text-brand-600 focus:ring-brand-500"
                    />
                    <div className="space-y-0.5">
                      <div className="font-bold text-slate-900 flex items-center space-x-1.5">
                        <Wallet className="w-3.5 h-3.5 text-emerald-600" />
                        <span>
                          {effectiveAccountType === 'SUPER_ADMIN' && !effectiveAccountDetails?.id
                            ? 'Central Provider Wallet Debit (Admin Direct)'
                            : 'Instant B2B Internal Wallet Debit'}
                        </span>
                      </div>
                      <div className="text-slate-500">
                        {effectiveAccountType === 'SUPER_ADMIN' && !effectiveAccountDetails?.id
                          ? 'Available Provider Pool: '
                          : 'Available Balance: '}
                        <strong className="text-emerald-700 font-mono">
                          {formatCurrency(availableWallet)}
                        </strong>
                      </div>
                      {!hasSufficientWallet && (
                        <div className="text-rose-600 font-bold text-[11px] pt-1">
                          Insufficient funds in wallet for instant ticket issue.
                        </div>
                      )}
                    </div>
                  </label>
                )}

                <label className="flex items-start space-x-3 p-3.5 rounded-xl border border-slate-200 bg-white cursor-pointer hover:bg-slate-50 transition-colors">
                  <input
                    type="radio"
                    name="modal_payment_method"
                    value="ONLINE_GATEWAY"
                    checked={paymentMethod === 'ONLINE_GATEWAY'}
                    onChange={() => setPaymentMethod('ONLINE_GATEWAY')}
                    className="mt-0.5 text-brand-600 focus:ring-brand-500"
                  />
                  <div className="space-y-0.5">
                    <div className="font-bold text-slate-900 flex items-center space-x-1.5">
                      <CreditCard className="w-3.5 h-3.5 text-brand-600" />
                      <span>Online Payment Gateway (Credit/Debit/UPI)</span>
                    </div>
                    <div className="text-slate-500">
                      Standard merchant transaction settlement.
                    </div>
                  </div>
                </label>
              </div>

              {/* Final Summary Card */}
              <div className="lg:col-span-5 bg-slate-900 text-white rounded-xl p-5 flex flex-col justify-between space-y-4">
                <div className="space-y-2">
                  <div className="text-xs text-slate-400 uppercase tracking-wide font-semibold">
                    Settlement Summary
                  </div>
                  <div className="text-xs text-slate-300">
                    {flight.airlineName} ({flight.flightNumber}) · {searchParams.origin} {isRoundTrip ? '⇄' : '→'} {searchParams.destination}
                  </div>
                  {returnFlight && (
                    <div className="text-xs text-slate-400">
                      Return: {returnFlight.airlineName} ({returnFlight.flightNumber}) · {searchParams.returnDate}
                    </div>
                  )}
                  <div className="text-xs text-slate-400">
                    Passenger Count: {passengers.length} · Instant PNR Issuance
                  </div>
                </div>
                <div className="pt-3 border-t border-slate-800">
                  <div className="text-xs text-slate-400">Total Deduction Amount</div>
                  <div className="text-2xl font-black text-emerald-400 font-mono mt-0.5">
                    {formatCurrency(totalAmount)}
                  </div>
                  {liveQuote?.isPriceChanged && !priceChangeAccepted && (
                    <div className="mt-3 p-3 rounded-lg bg-amber-500/15 border border-amber-400/40 text-amber-200 text-xs space-y-2">
                      <p className="font-semibold">
                        Airline fare changed during live verification to {formatCurrency(totalAmount)}.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setPriceChangeAccepted(true);
                          setError(null);
                        }}
                        className="px-3 py-1.5 rounded-md bg-amber-400 text-slate-950 font-bold text-xs hover:bg-amber-300 transition-colors"
                      >
                        Accept Updated Fare
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* STEP 4: Confirmed E-Ticket */}
          {step === 4 && issuedBooking && (
            <div className="text-center space-y-4 py-4">
              {(() => {
                const ticketReady = isEticketReady(issuedBooking);
                return (
                  <>
                    <div
                      className={`w-14 h-14 rounded-full flex items-center justify-center mx-auto shadow-sm ${
                        ticketReady
                          ? 'bg-emerald-100 text-emerald-600'
                          : 'bg-amber-100 text-amber-700'
                      }`}
                    >
                      {ticketReady ? (
                        <CheckCircle2 className="w-8 h-8" />
                      ) : (
                        <AlertCircle className="w-8 h-8" />
                      )}
                    </div>

                    <div className="space-y-1">
                      <h3 className="text-xl font-black text-slate-900 tracking-tight">
                        {ticketReady
                          ? 'Flight Booking Successfully Issued!'
                          : 'Payment Received — Ticket Issuance Pending'}
                      </h3>
                      <p className="text-xs text-slate-500">
                        {ticketReady
                          ? 'The reservation has been confirmed and ticketed with the provider.'
                          : 'Your payment is settled and the booking is awaiting final provider PNR confirmation. Once confirmed, the E-Ticket PDF will become available in Bookings.'}
                      </p>
                    </div>

                    {/* Ticket Details Box */}
                    <div className="bg-slate-50 border border-slate-200 rounded-2xl p-5 text-left space-y-3 font-mono text-xs">
                      <div className="flex justify-between border-b pb-2">
                        <span className="text-slate-500">Booking Reference:</span>
                        <span className="font-bold text-brand-900">
                          {issuedBooking.bookingReference || '-'}
                        </span>
                      </div>
                      <div className="flex justify-between border-b pb-2">
                        <span className="text-slate-500">
                          {issuedBooking.tboReturnPnr ? 'Outbound PNR:' : 'Airline PNR:'}
                        </span>
                        <span
                          className={`font-black ${
                            ticketReady ? 'text-emerald-600' : 'text-amber-700'
                          }`}
                        >
                          {issuedBooking.tboPnr || issuedBooking.pnr || 'ISSUANCE PENDING'}
                        </span>
                      </div>
                      {issuedBooking.tboReturnPnr && (
                        <div className="flex justify-between border-b pb-2">
                          <span className="text-slate-500">Return PNR:</span>
                          <span
                            className={`font-black ${
                              ticketReady ? 'text-emerald-600' : 'text-amber-700'
                            }`}
                          >
                            {issuedBooking.tboReturnPnr}
                          </span>
                        </div>
                      )}
                      <div className="flex justify-between items-center border-b pb-2">
                        <span className="text-slate-500">Carrier & Flight:</span>
                        <span className="font-bold text-slate-800 flex items-center gap-2 font-sans">
                          <AirlineLogo airlineCode={flight.airlineCode} airlineName={flight.airlineName} size="xs" />
                          <span>{flight.airlineName} ({flight.flightNumber})</span>
                        </span>
                      </div>
                      <div className="flex justify-between border-b pb-2">
                        <span className="text-slate-500">Settled Amount:</span>
                        <span className="font-bold text-slate-900">{formatCurrency(totalAmount)}</span>
                      </div>
                      <div className="flex justify-between items-center">
                        <span className="text-slate-500">Status:</span>
                        <Badge
                          className={
                            ticketReady
                              ? 'bg-emerald-600 text-white font-sans text-[10px]'
                              : 'bg-amber-600 text-white font-sans text-[10px]'
                          }
                        >
                          {issuedBooking.status || 'PENDING_VERIFICATION'}
                        </Badge>
                      </div>
                    </div>
                  </>
                );
              })()}
            </div>
          )}
        </div>

        {/* Footer Actions Bar */}
        <div className="bg-slate-50 border-t border-slate-200 p-4 sm:p-5 flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2.5">
          {step > 1 && step < 4 ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setStep((s) => (s - 1) as any)}
              disabled={submitting}
              className="text-xs w-full sm:w-auto"
            >
              <ChevronLeft className="w-3.5 h-3.5 shrink-0" />
              <span>Back</span>
            </Button>
          ) : (
            <div className="hidden sm:block" />
          )}

          {step === 1 && (
            <Button
              onClick={() => setStep(2)}
              className="bg-brand-600 hover:bg-brand-700 text-white font-bold text-xs px-6 w-full sm:w-auto sm:min-w-[220px] shadow-sm"
            >
              <span>Continue to Passenger Details</span>
              <ChevronRight className="w-4 h-4 shrink-0" />
            </Button>
          )}

          {step === 2 && (
            <Button
              onClick={() => {
                if (validateStep2()) setStep(3);
              }}
              className="bg-brand-600 hover:bg-brand-700 text-white font-bold text-xs px-6 w-full sm:w-auto sm:min-w-[220px] shadow-sm"
            >
              <span>Review Settlement &amp; Pay</span>
              <ChevronRight className="w-4 h-4 shrink-0" />
            </Button>
          )}

          {step === 3 && (
            isAuthenticated ? (
              <Button
                onClick={handleFinalBooking}
                isLoading={submitting}
                disabled={submitting || (paymentMethod === 'BUSINESS_WALLET' && !hasSufficientWallet)}
                className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs px-6 w-full sm:w-auto sm:min-w-[220px] shadow-md"
              >
                <span>{submitting ? 'Issuing Ticket...' : 'Confirm & Issue Ticket'}</span>
              </Button>
            ) : (
              <div className="text-[11px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-3 py-2 rounded-lg text-center sm:text-left">
                Sign in or create an account above to confirm &amp; issue ticket
              </div>
            )
          )}

          {step === 4 && (
            <div className="w-full flex flex-wrap items-center justify-end gap-3">
              <DownloadEticketButton booking={issuedBooking} variant="primary" size="sm" />
              {isEticketReady(issuedBooking) && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => window.print()}
                  className="text-xs flex items-center space-x-1"
                >
                  <Printer className="w-3.5 h-3.5 mr-1" /> Print
                </Button>
              )}
              <Button
                onClick={onClose}
                className="bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold"
              >
                Done
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
