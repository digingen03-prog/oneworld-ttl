'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Plane,
  ArrowLeft,
  ArrowRight,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  User,
  Users,
  Baby,
  Mail,
  Phone,
  Luggage,
  Utensils,
  CreditCard,
  FileText,
  Lock,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { apiClient } from '@/lib/api-client';
import { PassengerType } from '@/types';
import { AirlineLogo, AirlineCarrierHeader } from '@/components/flights/airline-logo';
import { FlightSegmentsBreakdown } from '@/components/flights/flight-segments-breakdown';
import { FareSummaryPanel } from '@/components/flights/fare-summary-panel';

interface PassengerFormData {
  type: PassengerType;
  title: 'MR' | 'MS' | 'MRS' | 'MSTR' | 'MISS';
  firstName: string;
  lastName: string;
  gender: 'MALE' | 'FEMALE';
  dateOfBirth: string;
  associatedAdultIndex?: number;
  passportNumber?: string;
  passportExpiry?: string;
  passportIssueCountry?: string;
}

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
  businessAccountId?: string;
  waiveMarkup?: boolean;
  adminContext?: string;
  verifiedAt: string;
}

export default function PassengerDetailsPage() {
  const router = useRouter();
  const [bookingPackage, setBookingPackage] = useState<SelectedBookingPackage | null>(null);
  const [loading, setLoading] = useState(true);
  const [validating, setValidating] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Form State
  const [passengers, setPassengers] = useState<PassengerFormData[]>([]);
  const [contact, setContact] = useState({
    email: '',
    countryCode: '+91',
    phone: '',
  });

  // UI & Validation State
  const [showPassportFields, setShowPassportFields] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [globalError, setGlobalError] = useState<string | null>(null);
  const [ssrData, setSsrData] = useState<any>(null);

  // Confirmation / Booking Draft State
  const [showConfirmationModal, setShowConfirmationModal] = useState(false);
  const [confirmedBooking, setConfirmedBooking] = useState<any>(null);
  const [paymentMethod, setPaymentMethod] = useState<'BUSINESS_WALLET' | 'ONLINE_GATEWAY'>('ONLINE_GATEWAY');
  const [userAccountType, setUserAccountType] = useState<string>('INDIVIDUAL');
  const [isSuperAdmin, setIsSuperAdmin] = useState<boolean>(false);
  const [showFareRulesPanel, setShowFareRulesPanel] = useState<boolean>(false);

  // 1. Load session data and initialize passengers (restoring saved traveller draft across login)
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const rawUser = localStorage.getItem('oneworld_user');
      if (rawUser) {
        try {
          const user = JSON.parse(rawUser);
          setIsSuperAdmin(user.role === 'SUPER_ADMIN');
          setUserAccountType(user.businessAccountType || 'INDIVIDUAL');
          if (user.businessAccountType === 'TRAVEL_AGENCY' || user.businessAccountType === 'CORPORATE') {
            setPaymentMethod('BUSINESS_WALLET');
          }
        } catch (e) {}
      }
      const stored = sessionStorage.getItem('oneworld_booking_review');
      if (stored) {
        try {
          const parsed: SelectedBookingPackage = JSON.parse(stored);
          setBookingPackage(parsed);
          if (parsed?.businessAccountId) {
            setPaymentMethod('BUSINESS_WALLET');
          }

          const adultsCount = Number(parsed.searchParams.adults) || 1;
          const childrenCount = Number(parsed.searchParams.children) || 0;
          const infantsCount = Number(parsed.searchParams.infants) || 0;
          const expectedTotal = adultsCount + childrenCount + infantsCount;

          // Restore saved traveller & contact draft if returning from same-tab login
          const savedDraftRaw = sessionStorage.getItem('oneworld_booking_traveller_draft');
          if (savedDraftRaw) {
            try {
              const savedDraft = JSON.parse(savedDraftRaw);
              if (
                savedDraft?.traceId === parsed.flight?.traceId &&
                Array.isArray(savedDraft?.passengers) &&
                savedDraft.passengers.length === expectedTotal
              ) {
                setPassengers(savedDraft.passengers);
                if (savedDraft.contact) setContact(savedDraft.contact);
                setLoading(false);
                return;
              }
            } catch {}
          }

          const initialPax: PassengerFormData[] = [];

          // Adults
          for (let i = 0; i < adultsCount; i++) {
            initialPax.push({
              type: PassengerType.ADULT,
              title: i === 0 ? 'MR' : 'MS',
              firstName: '',
              lastName: '',
              gender: i === 0 ? 'MALE' : 'FEMALE',
              dateOfBirth: '1990-01-01',
            });
          }

          // Children
          for (let i = 0; i < childrenCount; i++) {
            initialPax.push({
              type: PassengerType.CHILD,
              title: 'MSTR',
              firstName: '',
              lastName: '',
              gender: 'MALE',
              dateOfBirth: '2016-06-01',
            });
          }

          // Infants
          for (let i = 0; i < infantsCount; i++) {
            initialPax.push({
              type: PassengerType.INFANT,
              title: 'MSTR',
              firstName: '',
              lastName: '',
              gender: 'MALE',
              dateOfBirth: '2025-06-01',
              associatedAdultIndex: 0,
            });
          }

          setPassengers(initialPax);

          // Fetch SSR options in background
          if (parsed.flight?.traceId && parsed.flight?.resultIndex) {
            apiClient
              .post('/flights/ssr', {
                traceId: parsed.flight.traceId,
                resultIndex: parsed.flight.resultIndex,
              })
              .then((res: any) => {
                setSsrData(res?.data || res);
              })
              .catch((err) => {
                console.warn('SSR query notice:', err?.message || err);
              });
          }
        } catch (e) {
          console.warn('Error reading booking package from session:', e);
        }
      }
      setLoading(false);
    }
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="flex flex-col items-center space-y-3">
          <div className="w-10 h-10 border-4 border-brand-800 border-t-transparent rounded-full animate-spin" />
          <p className="text-sm font-semibold text-slate-600">Loading flight checkout details...</p>
        </div>
      </div>
    );
  }

  if (!bookingPackage) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-xl shadow-card p-6 text-center space-y-4">
          <AlertCircle className="w-12 h-12 text-amber-500 mx-auto" />
          <h2 className="text-xl font-bold text-slate-800">No Flight Selected</h2>
          <p className="text-sm text-slate-500">
            Please search for flights and select an itinerary to enter passenger information.
          </p>
          <Button variant="primary" onClick={() => router.push('/flights')}>
            Return to Flight Search
          </Button>
        </div>
      </div>
    );
  }

  const { flight, returnFlight, quote, searchParams } = bookingPackage;
  const activeReturnLeg = returnFlight || flight?.returnLeg || null;
  const verifiedFare = quote?.fare || flight?.fare || {};
  const flightSegments = quote?.segments?.length
    ? quote.segments
    : [
        ...(flight?.segments || []),
        ...(Array.isArray(returnFlight?.segments)
          ? returnFlight.segments.map((s: any) => ({ ...s, tripIndicator: 2 }))
          : []),
      ];
  const round2 = (v: number) => Math.round((Number(v) || 0) * 100) / 100;
  const totalAmount = quote?.fare?.totalSellingPrice
    ? round2(quote.fare.totalSellingPrice)
    : round2(
        Number(flight?.fare?.totalSellingPrice || 0) +
          Number(returnFlight?.fare?.totalSellingPrice || 0),
      );
  const adultList = passengers.map((p, idx) => ({ ...p, originalIndex: idx })).filter((p) => p.type === PassengerType.ADULT);

  // Update a single passenger field
  const updatePassenger = (index: number, field: keyof PassengerFormData, value: any) => {
    setPassengers((prev) => {
      const copy = [...prev];
      copy[index] = { ...copy[index], [field]: value };

      // Auto-sync gender based on title
      if (field === 'title') {
        if (value === 'MR' || value === 'MSTR') {
          copy[index].gender = 'MALE';
        } else if (value === 'MRS' || value === 'MS' || value === 'MISS') {
          copy[index].gender = 'FEMALE';
        }
      }
      return copy;
    });

    // Clear error for this field
    if (errors[`${index}_${field}`]) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[`${index}_${field}`];
        return next;
      });
    }
  };

  // Validate form client-side before calling backend API
  const validateForm = (): boolean => {
    const newErrors: Record<string, string> = {};

    // Validate Contact
    if (!contact.email.trim()) {
      newErrors['contact_email'] = 'Email is required';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.email.trim())) {
      newErrors['contact_email'] = 'Please enter a valid email address';
    }

    if (!contact.phone.trim()) {
      newErrors['contact_phone'] = 'Mobile number is required';
    } else if (!/^\d{8,15}$/.test(contact.phone.trim())) {
      newErrors['contact_phone'] = 'Mobile number must be 8 to 15 digits';
    }

    // Validate Passengers
    passengers.forEach((p, idx) => {
      if (!p.firstName.trim()) {
        newErrors[`${idx}_firstName`] = 'First name is required';
      } else if (!/^[a-zA-Z\s]+$/.test(p.firstName.trim())) {
        newErrors[`${idx}_firstName`] = 'Letters and spaces only';
      }

      if (!p.lastName.trim()) {
        newErrors[`${idx}_lastName`] = 'Last name is required';
      } else if (!/^[a-zA-Z\s]+$/.test(p.lastName.trim())) {
        newErrors[`${idx}_lastName`] = 'Letters and spaces only';
      }

      if (!p.dateOfBirth) {
        newErrors[`${idx}_dateOfBirth`] = 'Date of birth is required';
      } else {
        const birth = new Date(p.dateOfBirth);
        const ageInYears = (Date.now() - birth.getTime()) / (1000 * 60 * 60 * 24 * 365.25);

        if (p.type === PassengerType.ADULT && ageInYears < 12) {
          newErrors[`${idx}_dateOfBirth`] = 'Adult must be 12+ years old';
        } else if (p.type === PassengerType.CHILD && (ageInYears < 2 || ageInYears >= 12)) {
          newErrors[`${idx}_dateOfBirth`] = 'Child age must be between 2 and 11 years';
        } else if (p.type === PassengerType.INFANT && (ageInYears < 0 || ageInYears >= 2)) {
          newErrors[`${idx}_dateOfBirth`] = 'Infant age must be under 2 years';
        }
      }

      if (p.type === PassengerType.INFANT) {
        if (p.associatedAdultIndex === undefined || p.associatedAdultIndex < 0) {
          newErrors[`${idx}_associatedAdultIndex`] = 'Infant must be assigned to an adult';
        }
      }
    });

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  // Handle Proceed to Review Modal
  const handleValidateAndReview = async () => {
    setGlobalError(null);
    if (!validateForm()) {
      setGlobalError('Please resolve all highlighted fields before proceeding.');
      return;
    }

    setValidating(true);
    try {
      const payload = {
        traceId: flight.traceId,
        resultIndex: quote?.resultIndex || flight.resultIndex,
        ...(returnFlight?.resultIndex
          ? { returnResultIndex: quote?.returnResultIndex || returnFlight.resultIndex }
          : {}),
        ...(bookingPackage?.businessAccountId
          ? { businessAccountId: bookingPackage.businessAccountId }
          : {}),
        ...(bookingPackage?.waiveMarkup ? { waiveMarkup: true } : {}),
        contact: {
          email: contact.email.trim(),
          countryCode: contact.countryCode,
          phone: contact.phone.replace(/\D/g, ''),
        },
        passengers: passengers.map((p, idx) => ({
          type: p.type,
          title: p.title,
          firstName: p.firstName.trim(),
          lastName: p.lastName.trim(),
          gender: p.gender,
          dateOfBirth: p.dateOfBirth,
          associatedAdultIndex: p.type === PassengerType.INFANT ? p.associatedAdultIndex : undefined,
          isLead: idx === 0,
          passportNumber: p.passportNumber || undefined,
          passportExpiry: p.passportExpiry || undefined,
          passportIssueCountry: p.passportIssueCountry || undefined,
        })),
        ssrSelections: [],
      };

      const res: any = await apiClient.post('/bookings/validate', payload);
      if (res?.data?.valid || res?.valid) {
        setShowConfirmationModal(true);
      } else {
        setGlobalError('Provider validation failed. Please check passenger details.');
      }
    } catch (err: any) {
      setGlobalError(err?.message || 'Failed to validate passenger details with provider.');
    } finally {
      setValidating(false);
    }
  };

  // Handle Final Booking Creation
  const handleConfirmAndCreateDraft = async () => {
    if (typeof window !== 'undefined' && !localStorage.getItem('oneworld_access_token')) {
      sessionStorage.setItem(
        'oneworld_booking_traveller_draft',
        JSON.stringify({ traceId: flight.traceId, passengers, contact }),
      );
      setGlobalError('Please sign in to continue to payment. Your itinerary and traveller details are saved.');
      setShowConfirmationModal(false);
      router.push('/login?redirect=/flights/passengers');
      return;
    }

    setSubmitting(true);
    setGlobalError(null);

    try {
      const combinedTaxes = quote?.fare?.taxes ?? round2(Number(flight.fare?.taxes || 0) + Number(returnFlight?.fare?.taxes || 0));
      const combinedBase =
        verifiedFare.customerBaseFare ??
        verifiedFare.providerBase ??
        Math.max(0, round2(totalAmount - combinedTaxes));

      const payload = {
        traceId: flight.traceId,
        resultIndex: quote?.resultIndex || flight.resultIndex,
        ...(returnFlight?.resultIndex
          ? { returnResultIndex: quote?.returnResultIndex || returnFlight.resultIndex }
          : {}),
        ...(bookingPackage?.businessAccountId
          ? { businessAccountId: bookingPackage.businessAccountId }
          : {}),
        ...(bookingPackage?.waiveMarkup ? { waiveMarkup: true } : {}),
        contact: {
          email: contact.email.trim(),
          countryCode: contact.countryCode,
          phone: contact.phone.replace(/\D/g, ''),
        },
        passengers: passengers.map((p, idx) => ({
          type: p.type,
          title: p.title,
          firstName: p.firstName.trim(),
          lastName: p.lastName.trim(),
          gender: p.gender,
          dateOfBirth: p.dateOfBirth,
          associatedAdultIndex: p.type === PassengerType.INFANT ? p.associatedAdultIndex : undefined,
          isLead: idx === 0,
          passportNumber: p.passportNumber || undefined,
          passportExpiry: p.passportExpiry || undefined,
          passportIssueCountry: p.passportIssueCountry || undefined,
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
          origin: flight.departure?.airport || searchParams.origin,
          destination: flight.arrival?.airport || searchParams.destination,
          departureDate: searchParams.departureDate,
          returnDate: searchParams.returnDate,
          totalAmount: totalAmount,
          baseFare: combinedBase,
          taxes: combinedTaxes,
          currency: 'INR',
          segments: Array.isArray(flightSegments)
            ? flightSegments.map((seg: any) => ({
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

      const response: any = await apiClient.post('/bookings/draft', payload);
      const bookingData = response?.data || response;
      if (typeof window !== 'undefined') {
        sessionStorage.removeItem('oneworld_booking_traveller_draft');
      }
      setShowConfirmationModal(false);
      if (bookingData?.bookingReference) {
        router.push(`/flights/checkout/${bookingData.bookingReference}`);
      } else {
        setConfirmedBooking(bookingData);
      }
    } catch (err: any) {
      setGlobalError(err?.message || 'Error creating booking draft in system.');
    } finally {
      setSubmitting(false);
    }
  };

  // If Booking is confirmed & created, show the confirmation screen
  if (confirmedBooking) {
    return (
      <div className="min-h-screen bg-slate-50 py-10 px-4">
        <div className="max-w-3xl mx-auto space-y-6">
          <div className="bg-white rounded-2xl border border-emerald-200 p-8 shadow-card text-center space-y-4">
            <div className="w-16 h-16 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto shadow-sm">
              <CheckCircle2 className="w-9 h-9" />
            </div>
            <Badge variant="outline" className="bg-emerald-50 text-emerald-800 border-emerald-200 uppercase tracking-widest text-xs px-3 py-1">
              Booking Draft Confirmed & Stored
            </Badge>
            <h1 className="text-3xl font-extrabold text-slate-900">Passenger Reservation Created</h1>
            <p className="text-slate-500 text-sm max-w-lg mx-auto">
              Your flight booking request has been successfully recorded and registered in the ONE WORLD TOURS reservation engine.
            </p>

            <div className="bg-slate-50 rounded-xl p-5 border border-slate-200 max-w-md mx-auto space-y-2 text-left">
              <div className="flex justify-between items-center text-xs">
                <span className="text-slate-500">Booking Reference:</span>
                <span className="font-mono font-bold text-brand-800 text-sm">{confirmedBooking.bookingReference}</span>
              </div>
              <div className="flex justify-between items-center text-xs">
                <span className="text-slate-500">Status:</span>
                <span className="font-semibold text-amber-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                  {confirmedBooking.status || 'DRAFT (Ready for Payment)'}
                </span>
              </div>
              <div className="flex justify-between items-center text-xs">
                <span className="text-slate-500">Flight:</span>
                <span className="font-semibold text-slate-800 flex items-center gap-2">
                  <AirlineLogo
                    airlineCode={flight.airlineCode}
                    airlineName={flight.airlineName}
                    size="xs"
                  />
                  <span>{flight.airlineName} ({flight.flightNumber})</span>
                </span>
              </div>
              <div className="flex justify-between items-center text-xs">
                <span className="text-slate-500">Routing:</span>
                <span className="font-semibold text-slate-800">
                  {confirmedBooking.origin} → {confirmedBooking.destination}
                </span>
              </div>
              <div className="flex justify-between items-center text-xs">
                <span className="text-slate-500">Travel Date:</span>
                <span className="font-semibold text-slate-800">{confirmedBooking.departureDate}</span>
              </div>
              <div className="flex justify-between items-center text-xs border-t border-slate-200 pt-2 font-bold">
                <span className="text-slate-800">Total Payable Fare:</span>
                <span className="text-brand-800 text-base">₹{Number(confirmedBooking.totalSellingPrice).toLocaleString('en-IN')}</span>
              </div>
            </div>

            <div className="p-4 bg-amber-50 rounded-xl border border-amber-200 text-amber-800 text-xs text-left max-w-xl mx-auto space-y-1">
              <div className="flex items-center space-x-2 font-bold">
                <ShieldCheck className="w-4 h-4 text-amber-600" />
                <span>Booking &amp; Ticketing Verification Notice:</span>
              </div>
              <p>
                Passenger details and live fare quote have been strictly verified. No airline tickets are issued without final payment or wallet settlement.
              </p>
            </div>

            <div className="pt-4 flex flex-wrap justify-center gap-3">
              <Button
                variant="primary"
                onClick={() => router.push(`/flights/checkout/${confirmedBooking.bookingReference}`)}
              >
                Proceed to Final Review & Payment
                <ArrowRight className="w-4 h-4 ml-2" />
              </Button>
              <Button variant="outline" onClick={() => window.print()}>
                <FileText className="w-4 h-4 mr-2" />
                Print Reservation
              </Button>
              <Button variant="outline" onClick={() => router.push('/flights')}>
                Book Another Flight
              </Button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 py-8 px-4 sm:px-6 lg:px-8">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Stepper Header */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 text-xs font-semibold text-slate-500">
            <Link href="/flights" className="hover:text-brand-700 flex items-center">
              1. Search
            </Link>
            <span>/</span>
            <Link href="/flights" className="hover:text-brand-700">
              2. Select Flight
            </Link>
            <span>/</span>
            <Link href="/flights/review" className="hover:text-brand-700">
              3. Fare Review
            </Link>
            <span>/</span>
            <span className="text-brand-800 font-bold bg-brand-50 px-2 py-1 rounded">
              4. Passenger Details (Active)
            </span>
            <span>/</span>
            <span className="text-slate-400">5. Payment & E-Ticket</span>
          </div>

          <Link
            href="/flights/review"
            className="text-xs font-semibold text-slate-600 hover:text-brand-700 flex items-center space-x-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Fare Review</span>
          </Link>
        </div>

        {globalError && (
          <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-start space-x-3 text-red-800 text-sm">
            <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-semibold">Validation Notice</p>
              <p>{globalError}</p>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Main Flight Itinerary, Selected Fare, Contact & Passenger Forms (65-70% Left Column) */}
          <div className="lg:col-span-2 space-y-6">
            {/* A. Complete Multi-Segment Flight Itinerary */}
            <div className="bg-white rounded-xl border border-slate-200 p-5 sm:p-6 shadow-card space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-brand-50 text-brand-800 flex items-center justify-center">
                    <Plane className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-slate-900">Complete Flight Itinerary</h2>
                    <p className="text-xs text-slate-500">
                      {flight.departure?.airport || searchParams.origin}{' '}
                      {activeReturnLeg ? '⇄' : '→'}{' '}
                      {flight.arrival?.airport || searchParams.destination} · {searchParams.departureDate}
                      {activeReturnLeg && searchParams.returnDate ? ` – ${searchParams.returnDate}` : ''}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant={flight.refundable ? 'success' : 'outline'} className="text-[11px]">
                    {flight.refundable ? 'Refundable' : 'Non-Refundable'}
                  </Badge>
                  {(bookingPackage?.fareRules?.length ?? 0) > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowFareRulesPanel((v) => !v)}
                      className="text-xs font-semibold text-brand-700 hover:underline inline-flex items-center gap-1"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      {showFareRulesPanel ? 'Hide Rules' : 'Fare Rules'}
                    </button>
                  )}
                </div>
              </div>

              <FlightSegmentsBreakdown segments={flightSegments} detailed />

              {showFareRulesPanel && (bookingPackage?.fareRules?.length ?? 0) > 0 && (
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 max-h-48 overflow-y-auto text-xs text-slate-600 space-y-2">
                  {(bookingPackage?.fareRules || []).map((r: any, idx: number) => (
                    <div key={idx} className="space-y-1">
                      <div className="font-bold text-slate-800">
                        {r.origin} → {r.destination} ({r.airline})
                      </div>
                      <div
                        className="whitespace-pre-line text-[11px]"
                        dangerouslySetInnerHTML={{
                          __html: String(r.fareRuleDetail || 'Standard airline rules apply.')
                            .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, ''),
                        }}
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Contact Details Card */}
            <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-card space-y-4">
              <div className="flex items-center space-x-3 pb-3 border-b border-slate-100">
                <div className="w-8 h-8 rounded-lg bg-brand-50 text-brand-800 flex items-center justify-center font-bold">
                  <Mail className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900">Lead Contact Information</h2>
                  <p className="text-xs text-slate-500">E-tickets, flight notifications, and booking alerts will be sent here</p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="md:col-span-2">
                  <Input
                    label="Email Address *"
                    id="contact_email"
                    type="email"
                    placeholder="traveler@example.com"
                    value={contact.email}
                    onChange={(e) => {
                      setContact({ ...contact, email: e.target.value });
                      if (errors['contact_email']) {
                        setErrors((prev) => {
                          const n = { ...prev };
                          delete n['contact_email'];
                          return n;
                        });
                      }
                    }}
                    error={errors['contact_email']}
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-700 tracking-wide uppercase">
                    Country Code
                  </label>
                  <select
                    className="flex h-11 w-full rounded-lg border border-surface-border bg-white px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-700"
                    value={contact.countryCode}
                    onChange={(e) => setContact({ ...contact, countryCode: e.target.value })}
                  >
                    <option value="+91">🇮🇳 +91 (India)</option>
                    <option value="+1">🇺🇸 +1 (USA)</option>
                    <option value="+44">🇬🇧 +44 (UK)</option>
                    <option value="+971">🇦🇪 +971 (UAE)</option>
                    <option value="+65">🇸🇬 +65 (Singapore)</option>
                  </select>
                </div>

                <div className="md:col-span-3">
                  <Input
                    label="Mobile Number *"
                    id="contact_phone"
                    type="tel"
                    placeholder="9876543210"
                    value={contact.phone}
                    onChange={(e) => {
                      setContact({ ...contact, phone: e.target.value.replace(/\D/g, '') });
                      if (errors['contact_phone']) {
                        setErrors((prev) => {
                          const n = { ...prev };
                          delete n['contact_phone'];
                          return n;
                        });
                      }
                    }}
                    error={errors['contact_phone']}
                  />
                </div>
              </div>
            </div>

            {/* Dynamic Passenger Forms */}
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-900 flex items-center space-x-2">
                  <Users className="w-5 h-5 text-brand-800" />
                  <span>Passenger Details ({passengers.length} Total)</span>
                </h2>
                <button
                  type="button"
                  onClick={() => setShowPassportFields(!showPassportFields)}
                  className="text-xs font-semibold text-brand-700 hover:text-brand-900 flex items-center space-x-1"
                >
                  <span>{showPassportFields ? 'Hide Passport Fields' : 'Add Passport Details (Optional)'}</span>
                  {showPassportFields ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                </button>
              </div>

              {passengers.map((pax, idx) => {
                const isAdult = pax.type === PassengerType.ADULT;
                const isChild = pax.type === PassengerType.CHILD;
                const isInfant = pax.type === PassengerType.INFANT;
                const paxNum =
                  pax.type === PassengerType.ADULT
                    ? passengers.slice(0, idx + 1).filter((p) => p.type === PassengerType.ADULT).length
                    : pax.type === PassengerType.CHILD
                    ? passengers.slice(0, idx + 1).filter((p) => p.type === PassengerType.CHILD).length
                    : passengers.slice(0, idx + 1).filter((p) => p.type === PassengerType.INFANT).length;

                return (
                  <div key={idx} className="bg-white rounded-xl border border-slate-200 p-6 shadow-card space-y-4">
                    <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                      <div className="flex items-center space-x-2">
                        <div
                          className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold ${
                            isAdult
                              ? 'bg-brand-50 text-brand-800'
                              : isChild
                              ? 'bg-amber-50 text-amber-800'
                              : 'bg-purple-50 text-purple-800'
                          }`}
                        >
                          {isAdult ? <User className="w-4 h-4" /> : isChild ? <Users className="w-4 h-4" /> : <Baby className="w-4 h-4" />}
                        </div>
                        <div>
                          <h3 className="text-sm font-bold text-slate-900">
                            {isAdult ? `Adult ${paxNum}` : isChild ? `Child ${paxNum}` : `Infant ${paxNum}`}
                            {idx === 0 && <span className="ml-2 text-xs font-medium text-brand-700 bg-brand-50 px-2 py-0.5 rounded">Lead Passenger</span>}
                          </h3>
                          <p className="text-[11px] text-slate-400">
                            {isAdult ? '12+ years on travel date' : isChild ? '2 to 11 years on travel date' : 'Under 2 years (on lap)'}
                          </p>
                        </div>
                      </div>

                      <Badge variant="outline" className="text-[11px]">
                        {pax.type}
                      </Badge>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                      {/* Title */}
                      <div className="space-y-1.5">
                        <label className="block text-xs font-semibold text-slate-700 tracking-wide uppercase">
                          Title *
                        </label>
                        <select
                          className="flex h-11 w-full rounded-lg border border-surface-border bg-white px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-700"
                          value={pax.title}
                          onChange={(e) => updatePassenger(idx, 'title', e.target.value)}
                        >
                          {isAdult ? (
                            <>
                              <option value="MR">Mr.</option>
                              <option value="MS">Ms.</option>
                              <option value="MRS">Mrs.</option>
                            </>
                          ) : (
                            <>
                              <option value="MSTR">Mstr. (Boy)</option>
                              <option value="MISS">Miss. (Girl)</option>
                            </>
                          )}
                        </select>
                      </div>

                      {/* First Name */}
                      <div className="md:col-span-1">
                        <Input
                          label="First Name *"
                          id={`pax_${idx}_first`}
                          placeholder="First / Given name"
                          value={pax.firstName}
                          onChange={(e) => updatePassenger(idx, 'firstName', e.target.value)}
                          error={errors[`${idx}_firstName`]}
                        />
                      </div>

                      {/* Last Name */}
                      <div className="md:col-span-1">
                        <Input
                          label="Last Name *"
                          id={`pax_${idx}_last`}
                          placeholder="Surname / Last name"
                          value={pax.lastName}
                          onChange={(e) => updatePassenger(idx, 'lastName', e.target.value)}
                          error={errors[`${idx}_lastName`]}
                        />
                      </div>

                      {/* Date of Birth */}
                      <div className="space-y-1.5">
                        <Input
                          label="Date of Birth *"
                          id={`pax_${idx}_dob`}
                          type="date"
                          value={pax.dateOfBirth}
                          onChange={(e) => updatePassenger(idx, 'dateOfBirth', e.target.value)}
                          error={errors[`${idx}_dateOfBirth`]}
                        />
                      </div>

                      {/* Infant Associated Adult */}
                      {isInfant && (
                        <div className="md:col-span-4 bg-purple-50 p-3 rounded-lg border border-purple-200 space-y-1.5">
                          <label className="block text-xs font-semibold text-purple-900 tracking-wide uppercase">
                            Accompanying Adult Passenger *
                          </label>
                          <select
                            className="flex h-10 w-full rounded-lg border border-purple-200 bg-white px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-purple-700"
                            value={pax.associatedAdultIndex ?? 0}
                            onChange={(e) => updatePassenger(idx, 'associatedAdultIndex', Number(e.target.value))}
                          >
                            {adultList.map((adult, aIdx) => (
                              <option key={aIdx} value={adult.originalIndex}>
                                Adult {aIdx + 1} {adult.firstName ? `(${adult.firstName} ${adult.lastName})` : `(Passenger #${adult.originalIndex + 1})`}
                              </option>
                            ))}
                          </select>
                          {errors[`${idx}_associatedAdultIndex`] && (
                            <p className="text-xs text-red-600 font-medium">{errors[`${idx}_associatedAdultIndex`]}</p>
                          )}
                        </div>
                      )}

                      {/* Optional Passport Details */}
                      {showPassportFields && (
                        <div className="md:col-span-4 grid grid-cols-1 md:grid-cols-3 gap-3 bg-slate-50 p-3 rounded-lg border border-slate-200">
                          <Input
                            label="Passport Number"
                            placeholder="A1234567"
                            value={pax.passportNumber || ''}
                            onChange={(e) => updatePassenger(idx, 'passportNumber', e.target.value)}
                          />
                          <Input
                            label="Passport Expiry"
                            type="date"
                            value={pax.passportExpiry || ''}
                            onChange={(e) => updatePassenger(idx, 'passportExpiry', e.target.value)}
                          />
                          <Input
                            label="Issuing Country (e.g. IN)"
                            placeholder="IN"
                            maxLength={3}
                            value={pax.passportIssueCountry || ''}
                            onChange={(e) => updatePassenger(idx, 'passportIssueCountry', e.target.value.toUpperCase())}
                          />
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Optional SSR Inflight Services notice */}
            <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-card space-y-2">
              <div className="flex items-center space-x-2 text-slate-800 font-bold text-sm">
                <Luggage className="w-4 h-4 text-brand-800" />
                <span>Baggage & Inflight Services</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                  <div className="font-semibold text-slate-800">Check-in Baggage</div>
                  <div className="text-slate-500">15 Kg per adult/child included in ticket fare</div>
                </div>
                <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                  <div className="font-semibold text-slate-800">Cabin Baggage</div>
                  <div className="text-slate-500">7 Kg complimentary hand luggage per traveler</div>
                </div>
              </div>
            </div>
          </div>

          {/* Sticky Booking Summary Card */}
          <div className="space-y-6">
            <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-card space-y-5 sticky top-6">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <h3 className="font-bold text-slate-900 text-sm">Booking Summary</h3>
                <Badge variant="outline" className="bg-emerald-50 text-emerald-800 border-emerald-200 text-xs font-semibold">
                  Fare Locked
                </Badge>
              </div>

              {/* Mini Flight Details */}
              <div className="space-y-3 text-xs">
                <AirlineCarrierHeader
                  airlineCode={flight.airlineCode}
                  airlineName={flight.airlineName}
                  flightNumber={flight.flightNumber}
                  segments={flightSegments}
                  size="sm"
                  showCraft={false}
                />
                {flightSegments.length > 1 && (
                  <FlightSegmentsBreakdown segments={flightSegments} compact />
                )}
                <div className="flex items-center justify-between text-slate-600">
                  <span>Routing:</span>
                  <span className="font-semibold">
                    {flight.departure?.airport || searchParams.origin} {activeReturnLeg ? '⇄' : '→'} {flight.arrival?.airport || searchParams.destination}
                  </span>
                </div>
                <div className="flex items-center justify-between text-slate-600">
                  <span>Travel Date:</span>
                  <span className="font-semibold">
                    {searchParams.departureDate}
                    {activeReturnLeg && searchParams.returnDate ? ` • Return: ${searchParams.returnDate}` : ''}
                  </span>
                </div>
                <div className="flex items-center justify-between text-slate-600">
                  <span>Passengers:</span>
                  <span className="font-semibold">
                    {searchParams.adults}A {searchParams.children > 0 && `${searchParams.children}C`} {searchParams.infants > 0 && `${searchParams.infants}I`}
                  </span>
                </div>
              </div>

              {/* Itemized Fare Breakdown via Reusable Portal-Confidential FareSummaryPanel */}
              {(() => {
                const paxTaxes = Math.round(Number(verifiedFare.taxes || 0) * 100) / 100;
                const paxSelling = Math.round(Number(totalAmount || 0) * 100) / 100;
                const paxBaseAirfare =
                  Math.round(
                    Math.max(0, Number(verifiedFare.customerBaseFare ?? paxSelling - paxTaxes)) * 100,
                  ) / 100;
                return (
                  <FareSummaryPanel
                    currency={verifiedFare.currency || 'INR'}
                    baseFare={paxBaseAirfare}
                    taxes={paxTaxes}
                    totalPayable={paxSelling}
                    isSuperAdmin={isSuperAdmin}
                    providerBase={isSuperAdmin ? verifiedFare.providerBase : undefined}
                    markupAmount={isSuperAdmin ? verifiedFare.markup : undefined}
                    passengerSummaryLabel={`${searchParams.adults}A${searchParams.children > 0 ? ` ${searchParams.children}C` : ''}${searchParams.infants > 0 ? ` ${searchParams.infants}I` : ''}`}
                  />
                );
              })()}

              {/* B2B Settlement Method Selection */}
              {(userAccountType === 'TRAVEL_AGENCY' || userAccountType === 'CORPORATE') && (
                <div className="pt-3 border-t border-slate-100 space-y-2">
                  <div className="text-xs font-bold text-slate-800">Settlement Method</div>
                  <div className="space-y-1.5">
                    <label className="flex items-center space-x-2.5 p-2 rounded-lg border border-emerald-200 cursor-pointer bg-emerald-50/50 hover:bg-emerald-50">
                      <input
                        type="radio"
                        name="payment_choice"
                        value="BUSINESS_WALLET"
                        checked={paymentMethod === 'BUSINESS_WALLET'}
                        onChange={() => setPaymentMethod('BUSINESS_WALLET')}
                        className="text-brand-600 focus:ring-brand-500"
                      />
                      <div className="text-xs">
                        <div className="font-semibold text-emerald-950">B2B Business Wallet</div>
                        <div className="text-[10px] text-emerald-700">Instant reservation & provider ticketing</div>
                      </div>
                    </label>
                    <label className="flex items-center space-x-2.5 p-2 rounded-lg border border-slate-200 cursor-pointer hover:bg-slate-50">
                      <input
                        type="radio"
                        name="payment_choice"
                        value="ONLINE_GATEWAY"
                        checked={paymentMethod === 'ONLINE_GATEWAY'}
                        onChange={() => setPaymentMethod('ONLINE_GATEWAY')}
                        className="text-brand-600 focus:ring-brand-500"
                      />
                      <div className="text-xs">
                        <div className="font-semibold text-slate-900">Payment Gateway</div>
                        <div className="text-[10px] text-slate-500">Credit / Debit / NetBanking / UPI</div>
                      </div>
                    </label>
                  </div>
                </div>
              )}

              {/* CTA Button */}
              <div className="pt-2 space-y-3">
                <Button
                  variant="primary"
                  size="lg"
                  className="w-full font-bold shadow-md hover:shadow-lg"
                  disabled={validating || submitting}
                  onClick={handleValidateAndReview}
                >
                  {validating ? (
                    <div className="flex items-center space-x-2">
                      <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      <span>Validating with Provider...</span>
                    </div>
                  ) : (
                    <div className="flex items-center justify-center space-x-2">
                      <span>Review & Confirm Details</span>
                      <ArrowRight className="w-4 h-4" />
                    </div>
                  )}
                </Button>

                <div className="flex items-center justify-center space-x-1.5 text-[11px] text-slate-400 text-center">
                  <Lock className="w-3.5 h-3.5" />
                  <span>256-bit SSL Secure Checkout</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Confirmation & Payment Method Modal */}
      {showConfirmationModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-xl w-full max-h-[90vh] overflow-y-auto shadow-2xl border border-slate-200 p-6 space-y-5 animate-in fade-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-lg font-bold text-slate-900 flex items-center space-x-2">
                <ShieldCheck className="w-5 h-5 text-emerald-600" />
                <span>Confirm Passenger Reservation</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowConfirmationModal(false)}
                className="text-slate-400 hover:text-slate-600 text-sm font-bold"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="bg-slate-50 p-3 rounded-lg space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <AirlineCarrierHeader
                    airlineCode={flight.airlineCode}
                    airlineName={flight.airlineName}
                    flightNumber={flight.flightNumber}
                    segments={flightSegments}
                    size="sm"
                    showCraft={false}
                  />
                  <span className="text-xs font-semibold text-slate-700 shrink-0">
                    {flight.departure?.airport || searchParams.origin} → {flight.arrival?.airport || searchParams.destination}
                  </span>
                </div>
                <div className="text-slate-500">
                  Departure: {searchParams.departureDate}
                  {activeReturnLeg && searchParams.returnDate ? ` • Return: ${searchParams.returnDate}` : ''}
                </div>
              </div>

              <div>
                <span className="font-bold text-slate-700">Passengers ({passengers.length}):</span>
                <ul className="mt-1 space-y-1 list-disc list-inside text-slate-600">
                  {passengers.map((p, idx) => (
                    <li key={idx}>
                      <span className="font-semibold text-slate-800">{p.title}. {p.firstName} {p.lastName}</span> ({p.type}, DOB: {p.dateOfBirth})
                    </li>
                  ))}
                </ul>
              </div>

              <div>
                <span className="font-bold text-slate-700">Lead Contact:</span>
                <div className="text-slate-600">{contact.email} | {contact.countryCode} {contact.phone}</div>
              </div>

              <div className="border-t border-slate-200 pt-3 flex justify-between items-baseline font-bold text-slate-900">
                <span className="text-sm">Total Fare:</span>
                <span className="text-xl font-extrabold text-brand-800">₹{Number(totalAmount).toLocaleString('en-IN')}</span>
              </div>
            </div>

            <div className="p-3 bg-amber-50 rounded-lg border border-amber-200 text-amber-900 text-xs space-y-1">
              <p className="font-bold">Reservation Policy:</p>
              <p>Please double-check passenger names against government-issued photo IDs. Name corrections after ticket issuance may attract airline penalties.</p>
            </div>

            <div className="flex justify-end space-x-3 pt-2">
              <Button variant="outline" onClick={() => setShowConfirmationModal(false)} disabled={submitting}>
                Edit Details
              </Button>
              <Button variant="primary" onClick={handleConfirmAndCreateDraft} disabled={submitting}>
                {submitting ? (
                  <div className="flex items-center space-x-2">
                    <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    <span>Creating Reservation...</span>
                  </div>
                ) : (
                  <span>Confirm & Save Booking</span>
                )}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
