'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import {
  Plane,
  ArrowLeft,
  ArrowRight,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  CreditCard,
  Wallet,
  Users,
  Luggage,
  FileText,
  Printer,
  Download,
  Lock,
  Building2,
  Coins,
  AlertTriangle,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { formatCurrency } from '@/lib/utils';
import { apiClient } from '@/lib/api-client';
import { AirlineLogo, AirlineCarrierHeader } from '@/components/flights/airline-logo';
import { FlightSegmentsBreakdown } from '@/components/flights/flight-segments-breakdown';
import { DownloadEticketButton } from '@/components/bookings/download-eticket-button';
import { isEticketReady } from '@/lib/eticket-download';

export default function BookingCheckoutPage() {
  const params = useParams();
  const router = useRouter();
  const bookingReference = params.reference as string;

  const [booking, setBooking] = useState<any>(null);
  const [wallet, setWallet] = useState<any>(null);
  const [userProfile, setUserProfile] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Payment Options
  const [paymentMethod, setPaymentMethod] = useState<'ONLINE_GATEWAY' | 'BUSINESS_WALLET'>('ONLINE_GATEWAY');
  const [agreeTerms, setAgreeTerms] = useState(false);

  // Post-payment completed status
  const [completedResult, setCompletedResult] = useState<any>(null);
  const [activeView, setActiveView] = useState<'CONFIRMATION' | 'ETICKET' | 'INVOICE'>('CONFIRMATION');

  useEffect(() => {
    if (!bookingReference) return;
    setLoading(true);

    const promises: Promise<any>[] = [
      apiClient.get(`/bookings/${bookingReference}`),
      apiClient.get('/auth/me').catch(() => null),
      apiClient.get('/business-wallet').catch(() => null),
    ];

    Promise.all(promises)
      .then(([bookingRes, meRes, walletRes]) => {
        const data = bookingRes?.data || bookingRes;
        setBooking(data);
        if (
          data.status === 'TICKETED' ||
          data.status === 'CONFIRMED' ||
          data.status === 'PENDING_VERIFICATION'
        ) {
          setCompletedResult(data);
        }

        if (meRes) {
          const me = meRes?.data || meRes;
          setUserProfile(me);
          if (me?.role === 'SUPER_ADMIN') {
            setPaymentMethod('BUSINESS_WALLET');
          }
        }
        if (walletRes) {
          const normalizedWallet = walletRes?.data || walletRes;
          setWallet(normalizedWallet);
          // Auto-select Business Wallet if user is an agency or corporate account
          const bType =
            normalizedWallet?.businessAccountType || normalizedWallet?.businessAccount?.type;
          if (bType && bType !== 'INDIVIDUAL') {
            setPaymentMethod('BUSINESS_WALLET');
          }
        } else if (data?.businessAccountId) {
          // Super Admin booking on behalf of a Business Account
          setPaymentMethod('BUSINESS_WALLET');
        }
      })
      .catch((err) => {
        setError(err?.message || 'Failed to retrieve booking reservation details.');
      })
      .finally(() => {
        setLoading(false);
      });
  }, [bookingReference]);

  const handlePayAndConfirm = async () => {
    if (!agreeTerms) {
      setError('Please agree to the airline fare rules and cancellation terms.');
      return;
    }

    if (paymentMethod !== 'BUSINESS_WALLET') {
      setError(
        'Online payment is not currently available for individual bookings. Please use an authorized Travel Agency or Corporate Business Wallet.',
      );
      return;
    }

    if (paymentMethod === 'BUSINESS_WALLET' && !isSuperAdminDirect) {
      const availableBalance = Number(
        wallet?.wallet?.availableBalance ?? wallet?.balance ?? 0,
      );
      const payableAmount = Number(booking?.totalSellingPrice ?? 0);
      if (availableBalance < payableAmount) {
        setError(
          `Insufficient Business Wallet balance. Available: ${formatCurrency(
            availableBalance,
            'INR',
          )}, Required: ${formatCurrency(
            payableAmount,
            'INR',
          )}. Please contact Super Admin for wallet allocation.`,
        );
        return;
      }
    }

    setError(null);
    setSubmitting(true);

    try {
      const payload = {
        bookingReference,
        paymentMethod,
        agreeTerms: true,
      };

      const res: any = await apiClient.post('/bookings/confirm', payload);
      const data = res?.data || res;
      setCompletedResult(data);
      window.dispatchEvent(new Event('oneworld-wallet-updated'));
      router.push(`/bookings/confirmation/${bookingReference}`);
    } catch (err: any) {
      setError(err?.message || 'Payment processing failed. Please check your payment details.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="flex flex-col items-center space-y-3">
          <div className="w-10 h-10 border-4 border-brand-800 border-t-transparent rounded-full animate-spin" />
          <p className="text-sm font-semibold text-slate-600">Retrieving booking reservation details...</p>
        </div>
      </div>
    );
  }

  if (error && !booking) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-xl shadow-card p-6 text-center space-y-4">
          <AlertCircle className="w-12 h-12 text-rose-500 mx-auto" />
          <h2 className="text-xl font-bold text-slate-800">Reservation Not Found</h2>
          <p className="text-sm text-slate-500">{error}</p>
          <Button onClick={() => router.push('/flights')}>
            Return to Flight Search
          </Button>
        </div>
      </div>
    );
  }

  const activeRecord = completedResult || booking;
  const segment = activeRecord?.segments?.[0] || {};
  const breakdown = activeRecord?.priceBreakdown || {};
  const currency = activeRecord?.currency || breakdown.currency || 'INR';
  const totalAmount = Math.round(Number(activeRecord?.totalSellingPrice || 0) * 100) / 100;
  const taxesAndFees =
    Math.round(
      Number(
        activeRecord?.invoiceSummary?.taxesAndFees ??
          breakdown.totalTaxesAndFees ??
          Number(breakdown.taxes || 0) + Number(breakdown.providerCharges || 0),
      ) * 100,
    ) / 100;
  const customerTaxableFare =
    Math.round(
      Math.max(
        0,
        Number(
          activeRecord?.invoiceSummary?.taxableAmount ??
            breakdown.customerBaseFare ??
            totalAmount - taxesAndFees,
        ),
      ) * 100,
    ) / 100;
  const isSuperAdminDirect = userProfile?.role === 'SUPER_ADMIN' && !activeRecord?.businessAccountId;
  const isB2BUser = Boolean(
    wallet?.businessAccountId || wallet?.businessAccount || activeRecord?.businessAccountId,
  );
  const canSettleWithWallet = isB2BUser || userProfile?.role === 'SUPER_ADMIN';
  const availableBal = Number(
    wallet?.wallet?.availableBalance ??
      wallet?.balance ??
      activeRecord?.businessAccount?.wallet?.availableBalance ??
      activeRecord?.businessAccount?.wallet?.balance ??
      0,
  );
  const businessAccountName =
    wallet?.businessAccountName ||
    wallet?.businessAccount?.name ||
    activeRecord?.businessAccount?.name ||
    null;
  const businessAccountCode =
    wallet?.businessAccount?.code || activeRecord?.businessAccount?.code || null;
  const hasInsufficientWalletFunds = paymentMethod === 'BUSINESS_WALLET' && availableBal < totalAmount;

  // Render Post-Payment Confirmation / E-Ticket / Invoice
  if (completedResult) {
    return (
      <div className="min-h-screen bg-slate-50 py-10 px-4 sm:px-6 lg:px-8">
        <div className="max-w-4xl mx-auto space-y-6">
          {/* Header Action Bar */}
          <div className="flex flex-wrap items-center justify-between gap-4 bg-white p-4 rounded-xl border border-slate-200 shadow-sm print:hidden">
            <div className="flex flex-wrap gap-2">
              <Button
                variant={activeView === 'CONFIRMATION' ? 'default' : 'outline'}
                size="sm"
                onClick={() => setActiveView('CONFIRMATION')}
              >
                Booking Overview
              </Button>
              <Button
                variant={activeView === 'ETICKET' ? 'default' : 'outline'}
                size="sm"
                onClick={() => setActiveView('ETICKET')}
              >
                <FileText className="w-4 h-4 mr-1.5" />
                View E-Ticket
              </Button>
              <Button
                variant={activeView === 'INVOICE' ? 'default' : 'outline'}
                size="sm"
                onClick={() => setActiveView('INVOICE')}
              >
                <Download className="w-4 h-4 mr-1.5" />
                Tax Invoice
              </Button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <DownloadEticketButton booking={completedResult} variant="primary" size="sm" />
              <Button variant="outline" size="sm" onClick={() => window.print()}>
                <Printer className="w-4 h-4 mr-1.5" />
                Print
              </Button>
              <Button variant="outline" size="sm" onClick={() => router.push('/')}>
                Book Another Flight
              </Button>
            </div>
          </div>

          {/* E-Ticket View */}
          {activeView === 'ETICKET' && (
            <div className="bg-white rounded-2xl border border-slate-200 p-8 shadow-card space-y-6 print:border-none print:shadow-none">
              <div className="flex justify-between items-start border-b border-slate-200 pb-4">
                <div>
                  <h1 className="text-2xl font-black text-brand-800 tracking-wider">ONE WORLD TOURS & TRAVEL</h1>
                  <p className="text-xs text-slate-500">Official Electronic Flight Ticket Passenger Receipt</p>
                </div>
                <div className="text-right text-xs">
                  <div className="font-bold text-slate-800">Booking Ref: {completedResult.bookingReference}</div>
                  <div className="text-slate-500">Issued: {new Date(completedResult.createdAt).toLocaleDateString()}</div>
                </div>
              </div>

              {/* Status Banner */}
              <div
                className={`p-4 rounded-xl flex items-center justify-between text-xs border ${
                  isEticketReady(completedResult)
                    ? 'bg-emerald-50 border-emerald-200'
                    : 'bg-amber-50 border-amber-200'
                }`}
              >
                <div
                  className={`flex items-center space-x-2 font-bold ${
                    isEticketReady(completedResult) ? 'text-emerald-900' : 'text-amber-900'
                  }`}
                >
                  {isEticketReady(completedResult) ? (
                    <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                  ) : (
                    <AlertCircle className="w-5 h-5 text-amber-600" />
                  )}
                  <span>Ticket Status: {completedResult.status}</span>
                </div>
                <div
                  className={`font-mono font-bold ${
                    isEticketReady(completedResult) ? 'text-emerald-800' : 'text-amber-800'
                  }`}
                >
                  {completedResult.tboReturnPnr
                    ? `PNR: OB ${completedResult.tboPnr} | IB ${completedResult.tboReturnPnr}`
                    : `PNR: ${completedResult.tboPnr || 'ISSUANCE PENDING'}`}
                </div>
              </div>

              {/* Flight Itinerary */}
              <div className="border border-slate-200 rounded-xl overflow-x-auto">
                <div className="bg-slate-50 px-4 py-2 text-xs font-bold text-slate-700 border-b border-slate-200">
                  Flight Itinerary
                </div>
                <div className="p-4 space-y-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <AirlineCarrierHeader
                      airlineCode={segment.airlineCode}
                      airlineName={segment.airlineName}
                      flightNumber={segment.flightNumber}
                      segments={completedResult.segments || booking?.segments}
                      size="sm"
                    />
                    <span className="font-bold text-slate-700">Class: Economy</span>
                  </div>
                  {(completedResult.segments || booking?.segments)?.length > 1 && (
                    <FlightSegmentsBreakdown
                      segments={completedResult.segments || booking?.segments}
                      compact
                    />
                  )}
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <div className="text-slate-400">Departure:</div>
                      <div className="font-bold text-slate-800 text-sm">{segment.originAirport || booking.origin}</div>
                      <div className="text-slate-500">{segment.departureTime?.replace('T', ' ').slice(0, 16)}</div>
                    </div>
                    <div>
                      <div className="text-slate-400">Arrival:</div>
                      <div className="font-bold text-slate-800 text-sm">{segment.destinationAirport || booking.destination}</div>
                      <div className="text-slate-500">{segment.arrivalTime?.replace('T', ' ').slice(0, 16)}</div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Passenger Manifest & Ticket Numbers */}
              <div className="border border-slate-200 rounded-xl overflow-x-auto">
                <div className="bg-slate-50 px-4 py-2 text-xs font-bold text-slate-700 border-b border-slate-200">
                  Passenger Manifest & E-Ticket Numbers
                </div>
                <div className="divide-y divide-slate-100 text-xs">
                  {completedResult.passengers?.map((p: any, idx: number) => (
                    <div key={idx} className="p-3 flex justify-between items-center">
                      <div>
                        <span className="font-bold text-slate-900">{p.title}. {p.firstName} {p.lastName}</span>
                        <span className="ml-2 text-slate-400">({p.type}, DOB: {p.dateOfBirth})</span>
                      </div>
                      <div className="font-mono font-semibold text-brand-800">
                        Ticket:{' '}
                        {isEticketReady(completedResult) && completedResult.tickets?.[idx]?.ticketNumber
                          ? completedResult.tickets[idx].ticketNumber
                          : 'PENDING ISSUANCE'}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Baggage info */}
              <div className="p-3 bg-slate-50 rounded-lg text-xs text-slate-600 flex justify-between">
                <span>Check-in Baggage: 15 Kg standard</span>
                <span>Cabin Baggage: 7 Kg complimentary</span>
              </div>
            </div>
          )}

          {/* Tax Invoice View */}
          {activeView === 'INVOICE' && (
            <div className="bg-white rounded-2xl border border-slate-200 p-8 shadow-card space-y-6 print:border-none print:shadow-none">
              <div className="flex justify-between items-start border-b border-slate-200 pb-4">
                <div>
                  <h1 className="text-2xl font-black text-brand-800 tracking-wider">ONE WORLD TOURS & TRAVEL</h1>
                  <p className="text-xs text-slate-500">Official GST Tax Invoice & Accounting Voucher</p>
                </div>
                <div className="text-right text-xs">
                  <div className="font-bold text-slate-800">Invoice: INV-{completedResult.bookingReference}</div>
                  <div className="text-slate-500">Date: {new Date(completedResult.createdAt).toLocaleDateString()}</div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 text-xs">
                <div className="p-4 bg-slate-50 rounded-xl border border-slate-200">
                  <span className="font-bold text-slate-700 block mb-1">Billed By:</span>
                  <p className="font-bold text-slate-900">One World Tours and Travel Pvt. Ltd.</p>
                  <p className="text-slate-500">Connaught Place, New Delhi, India</p>
                  <p className="text-slate-500">GSTIN: 07AAAAO1111A1Z1</p>
                </div>
                <div className="p-4 bg-slate-50 rounded-xl border border-slate-200">
                  <span className="font-bold text-slate-700 block mb-1">Billed To:</span>
                  <p className="font-bold text-slate-900">
                    {businessAccountName || `${completedResult.passengers?.[0]?.firstName} ${completedResult.passengers?.[0]?.lastName}`}
                  </p>
                  <p className="text-slate-500">
                    Account: {businessAccountCode || 'Customer Account'}
                  </p>
                  <p className="text-slate-500">Payment: {completedResult.payment?.method || 'Direct Ledger Settlement'}</p>
                </div>
              </div>

              <div className="border border-slate-200 rounded-xl overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 font-bold text-slate-700">
                    <tr>
                      <th className="p-3">Description</th>
                      <th className="p-3 text-right">Airfare (Taxable)</th>
                      <th className="p-3 text-right">Taxes &amp; Airport Fees</th>
                      <th className="p-3 text-right">Total Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td className="p-3 font-medium">Air Passenger Transportation ({completedResult.origin || booking.origin} → {completedResult.destination || booking.destination})</td>
                      <td className="p-3 text-right font-mono">{formatCurrency(customerTaxableFare, currency)}</td>
                      <td className="p-3 text-right font-mono">{formatCurrency(taxesAndFees, currency)}</td>
                      <td className="p-3 text-right font-bold font-mono">{formatCurrency(totalAmount, currency)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <div className="flex justify-end text-xs">
                <div className="w-72 space-y-1.5 p-4 bg-slate-50 rounded-xl border border-slate-200">
                  <div className="flex justify-between text-slate-600">
                    <span>Airfare Subtotal:</span>
                    <span className="font-mono">{formatCurrency(customerTaxableFare, currency)}</span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>Taxes &amp; Statutory Fees:</span>
                    <span className="font-mono">{formatCurrency(taxesAndFees, currency)}</span>
                  </div>
                  <div className="flex justify-between font-extrabold text-sm text-slate-900 pt-2 border-t border-slate-200">
                    <span>Grand Total:</span>
                    <span className="text-brand-800">{formatCurrency(totalAmount, currency)}</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Overview View */}
          {activeView === 'CONFIRMATION' && (
            <div className="bg-white rounded-2xl border border-slate-200 p-8 shadow-card space-y-6 text-center">
              {(() => {
                const ticketReady = isEticketReady(completedResult);
                return (
                  <>
                    <div
                      className={`w-16 h-16 rounded-full flex items-center justify-center mx-auto ${
                        ticketReady
                          ? 'bg-emerald-100 text-emerald-600'
                          : 'bg-amber-100 text-amber-700'
                      }`}
                    >
                      {ticketReady ? (
                        <CheckCircle2 className="w-9 h-9" />
                      ) : (
                        <AlertCircle className="w-9 h-9" />
                      )}
                    </div>
                    <div className="space-y-1">
                      <h2 className="text-2xl font-bold text-slate-900">
                        {ticketReady
                          ? 'Flight Booking Confirmed & Ticketed!'
                          : 'Payment Received — Ticketing Verification Pending'}
                      </h2>
                      <p className="text-xs text-slate-500">
                        {ticketReady
                          ? 'Your payment has been settled, ledger entries confirmed, and provider ticketing executed.'
                          : 'Your payment has been settled and the reservation is awaiting final airline PNR & e-ticket issuance.'}
                      </p>
                    </div>
                  </>
                );
              })()}

              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 max-w-md mx-auto text-xs space-y-2 text-left">
                <div className="flex justify-between items-center">
                  <span className="text-slate-500">Booking Reference:</span>
                  <span className="font-bold font-mono text-slate-900">{completedResult.bookingReference}</span>
                </div>
                {(segment.airlineName || segment.airlineCode) && (
                  <div className="flex justify-between items-center">
                    <span className="text-slate-500">Airline & Flight:</span>
                    <span className="font-semibold text-slate-800 flex items-center gap-2">
                      <AirlineLogo
                        airlineCode={segment.airlineCode}
                        airlineName={segment.airlineName}
                        size="xs"
                      />
                      <span>
                        {segment.airlineName || segment.airlineCode} ({segment.flightNumber})
                      </span>
                    </span>
                  </div>
                )}
                <div className="flex justify-between items-center">
                  <span className="text-slate-500">Payment Status:</span>
                  <span className="font-bold text-emerald-700">
                    {completedResult.paymentStatus || (completedResult.payment?.status === 'SUCCESS' ? 'SETTLED' : 'CONFIRMED')}
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-500">Ticket Status:</span>
                  <span
                    className={`font-bold ${
                      isEticketReady(completedResult) ? 'text-emerald-700' : 'text-amber-700'
                    }`}
                  >
                    {completedResult.ticketStatus || completedResult.status}
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-500">
                    {completedResult.tboReturnPnr ? 'Outbound PNR:' : 'Airline PNR:'}
                  </span>
                  <span
                    className={`font-bold font-mono ${
                      isEticketReady(completedResult) ? 'text-emerald-700' : 'text-amber-700'
                    }`}
                  >
                    {completedResult.tboPnr || 'ISSUANCE PENDING'}
                  </span>
                </div>
                {completedResult.tboReturnPnr && (
                  <div className="flex justify-between items-center">
                    <span className="text-slate-500">Return PNR:</span>
                    <span
                      className={`font-bold font-mono ${
                        isEticketReady(completedResult) ? 'text-emerald-700' : 'text-amber-700'
                      }`}
                    >
                      {completedResult.tboReturnPnr}
                    </span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-slate-500">Total Amount:</span>
                  <span className="font-bold text-slate-900">{formatCurrency(totalAmount, currency)}</span>
                </div>
              </div>

              <div className="flex flex-wrap justify-center gap-3 pt-3">
                <DownloadEticketButton booking={completedResult} variant="primary" size="md" />
                <Button variant="outline" onClick={() => setActiveView('ETICKET')}>
                  <FileText className="w-4 h-4 mr-2" />
                  View Summary
                </Button>
                <Button variant="outline" onClick={() => setActiveView('INVOICE')}>
                  <Download className="w-4 h-4 mr-2" />
                  View Invoice
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  // Pre-payment Review & Payment Selection UI
  return (
    <div className="min-h-screen bg-slate-50 py-8 px-4 sm:px-6 lg:px-8">
      <div className="max-w-5xl mx-auto space-y-6">
        {/* Stepper Header */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center space-x-2 text-xs font-semibold text-slate-500">
            <Link href="/" className="hover:text-brand-700">1. Search</Link>
            <span>/</span>
            <Link href="/" className="hover:text-brand-700">2. Select Flight</Link>
            <span>/</span>
            <span className="text-brand-800 font-bold bg-brand-50 px-2 py-1 rounded">
              3. Final Review & Payment (Active)
            </span>
          </div>

          <Link
            href="/"
            className="text-xs font-semibold text-slate-600 hover:text-brand-700 flex items-center space-x-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Search Flights</span>
          </Link>
        </div>

        {error && (
          <div className="bg-rose-50 border border-rose-200 rounded-xl p-4 flex items-start space-x-3 text-rose-800 text-sm">
            <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Notice</p>
              <p>{error}</p>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Main Review Column */}
          <div className="lg:col-span-2 space-y-6">
            {/* Flight Itinerary Card */}
            <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                <AirlineCarrierHeader
                  airlineCode={segment.airlineCode}
                  airlineName={segment.airlineName || segment.airlineCode || 'Commercial Airline'}
                  flightNumber={segment.flightNumber || 'FLT-101'}
                  segments={booking?.segments}
                  size="md"
                />
                <Badge variant="outline" className="bg-brand-50 text-brand-800 border-brand-200 text-xs">
                  Confirmed Schedule
                </Badge>
              </div>

              {Array.isArray(booking?.segments) && booking.segments.length > 1 && (
                <FlightSegmentsBreakdown segments={booking.segments} compact />
              )}

              <div className="grid grid-cols-2 gap-4 text-xs">
                <div>
                  <div className="text-slate-400">Departure:</div>
                  <div className="font-bold text-slate-900 text-sm">{booking.origin}</div>
                  <div className="text-slate-500">{segment.departureTime?.replace('T', ' ').slice(0, 16) || booking.departureDate}</div>
                </div>
                <div>
                  <div className="text-slate-400">Arrival:</div>
                  <div className="font-bold text-slate-900 text-sm">{booking.destination}</div>
                  <div className="text-slate-500">{segment.arrivalTime?.replace('T', ' ').slice(0, 16) || 'Scheduled'}</div>
                </div>
              </div>
              {booking.returnDate && (
                <div className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2 font-medium">
                  Round-Trip Return Date: {String(booking.returnDate).slice(0, 10)}
                </div>
              )}
            </div>

            {/* Passenger Manifest Card */}
            <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm space-y-4">
              <div className="flex items-center space-x-2 text-slate-900 font-bold text-base pb-3 border-b border-slate-100">
                <Users className="w-5 h-5 text-brand-800" />
                <span>Verified Passenger Manifest ({booking.passengers?.length || 1} Travelers)</span>
              </div>

              <div className="divide-y divide-slate-100 text-xs">
                {booking.passengers?.map((p: any, idx: number) => (
                  <div key={idx} className="py-2.5 flex justify-between items-center">
                    <div>
                      <span className="font-bold text-slate-900">{p.title}. {p.firstName} {p.lastName}</span>
                      <span className="ml-2 text-slate-400">({p.type}, DOB: {p.dateOfBirth})</span>
                    </div>
                    <Badge variant="outline" className="text-[10px]">
                      {p.gender}
                    </Badge>
                  </div>
                ))}
              </div>
            </div>

            {/* Payment Method Selector */}
            <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm space-y-4">
              <div className="flex items-center space-x-2 text-slate-900 font-bold text-base pb-3 border-b border-slate-100">
                <CreditCard className="w-5 h-5 text-brand-800" />
                <span>Settlement Method</span>
              </div>

              {canSettleWithWallet ? (
                <div className="grid grid-cols-1 gap-4">
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('BUSINESS_WALLET')}
                    className={`p-4 rounded-xl border-2 text-left transition-all space-y-2 ${
                      paymentMethod === 'BUSINESS_WALLET'
                        ? 'border-brand-800 bg-brand-50/50 shadow-sm'
                        : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-sm text-slate-900">
                        {isSuperAdminDirect ? 'Central Provider Wallet (Super Admin)' : 'B2B Business Wallet'}
                      </span>
                      <Wallet className="w-4 h-4 text-brand-800" />
                    </div>
                    <p className="text-xs text-slate-500">
                      {isSuperAdminDirect
                        ? 'Authorized Super Admin direct settlement from central provider pool'
                        : 'Direct atomic debit from your prepaid business wallet in double-entry ledger'}
                    </p>
                  </button>
                </div>
              ) : (
                <div className="p-4 rounded-xl border border-amber-200 bg-amber-50 text-xs text-amber-900 flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold">Online Payment Unavailable</p>
                    <p className="mt-0.5">
                      Online payment is not currently available for individual bookings. Please contact One World Tours &amp; Travel support or book through an authorized Travel Agency / Corporate account.
                    </p>
                  </div>
                </div>
              )}

              {/* Business Wallet Balance Status if Selected */}
              {paymentMethod === 'BUSINESS_WALLET' && (
                <div
                  className={`p-4 rounded-xl border text-xs space-y-2 ${
                    hasInsufficientWalletFunds
                      ? 'bg-rose-50 border-rose-200 text-rose-900'
                      : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  }`}
                >
                  <div className="flex items-center justify-between font-bold">
                    <div className="flex items-center gap-1.5">
                      <Wallet className="w-4 h-4" />
                      <span>{businessAccountName || 'Business Wallet'} Balance:</span>
                    </div>
                    <span className="text-sm font-mono">{formatCurrency(availableBal, currency)}</span>
                  </div>

                  {hasInsufficientWalletFunds ? (
                    <div className="flex items-start gap-1.5 text-rose-700">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>
                        Insufficient funds to complete this booking. You need{' '}
                        {formatCurrency(totalAmount - availableBal, 'INR')} more in allocated credit. Please contact Super Admin.
                      </span>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1.5 text-emerald-700">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>Sufficient balance available. Amount will be atomically debited upon confirmation.</span>
                    </div>
                  )}
                </div>
              )}

              {/* Terms Checkbox */}
              <div className="pt-3 border-t border-slate-100">
                <label className="flex items-start space-x-3 text-xs text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={agreeTerms}
                    onChange={(e) => setAgreeTerms(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 text-brand-800 focus:ring-brand-700"
                  />
                  <span>
                    I confirm traveler names match official photo IDs and accept the airline fare rules and cancellation terms.
                  </span>
                </label>
              </div>
            </div>
          </div>

          {/* Sticky Fare Summary Sidebar */}
          <div className="space-y-6">
            <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm space-y-5 sticky top-6">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <h3 className="font-bold text-slate-900 text-sm">Payment Breakdown</h3>
                <Badge variant="outline" className="bg-emerald-50 text-emerald-800 border-emerald-200 text-xs font-semibold">
                  Fare Locked
                </Badge>
              </div>

              <div className="space-y-2 text-xs">
                <div className="flex justify-between text-slate-600">
                  <span>Airfare (Base &amp; Fare Charges)</span>
                  <span className="font-semibold text-slate-800">
                    {formatCurrency(customerTaxableFare, currency)}
                  </span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Aviation Taxes &amp; Fees</span>
                  <span className="font-semibold text-slate-800">
                    {formatCurrency(taxesAndFees, currency)}
                  </span>
                </div>
                <div className="pt-2 border-t border-slate-200 flex justify-between items-baseline font-bold text-slate-900">
                  <span className="text-sm">Total Payable</span>
                  <span className="text-2xl font-extrabold text-brand-800">
                    {formatCurrency(totalAmount, currency)}
                  </span>
                </div>
              </div>

              <div className="pt-2 space-y-3">
                <Button
                  size="lg"
                  className="w-full font-bold shadow-md hover:shadow-lg"
                  disabled={submitting || !agreeTerms || !canSettleWithWallet || hasInsufficientWalletFunds}
                  onClick={handlePayAndConfirm}
                >
                  {submitting ? (
                    <div className="flex items-center space-x-2">
                      <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      <span>Settling Ledger & Payment...</span>
                    </div>
                  ) : (
                    <div className="flex items-center justify-center space-x-2">
                      <span>Pay & Complete Booking</span>
                      <ArrowRight className="w-4 h-4" />
                    </div>
                  )}
                </Button>

                <div className="flex items-center justify-center space-x-1.5 text-[11px] text-slate-400 text-center">
                  <Lock className="w-3.5 h-3.5" />
                  <span>256-bit Secure Double-Entry Settlement</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
