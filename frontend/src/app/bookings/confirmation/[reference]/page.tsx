'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  CheckCircle2,
  Clock,
  AlertTriangle,
  Printer,
  LayoutDashboard,
  FileText,
  Users,
  Luggage,
  LifeBuoy,
  ShieldCheck,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { apiClient } from '@/lib/api-client';
import { formatCurrency, formatDate, unwrapData } from '@/lib/utils';
import { FlightSegmentsBreakdown } from '@/components/flights/flight-segments-breakdown';
import { DownloadEticketButton } from '@/components/bookings/download-eticket-button';
import { isEticketReady } from '@/lib/eticket-download';

function derivePaymentStatusLabel(booking: any): {
  label: string;
  tone: 'success' | 'warning' | 'danger' | 'neutral';
} {
  const latestPayment = booking?.payments?.[0];
  if (latestPayment?.status === 'SUCCESS' || booking?.walletReservation?.status === 'SETTLED') {
    return { label: 'Payment Successful', tone: 'success' };
  }
  if (booking?.walletReservation?.status === 'PENDING') {
    return { label: 'Wallet Reserved', tone: 'warning' };
  }
  if (latestPayment?.status === 'FAILED') {
    return { label: 'Payment Failed', tone: 'danger' };
  }
  if (booking?.status === 'PAYMENT_CONFIRMED' || booking?.status === 'TICKETED') {
    return { label: 'Payment Successful', tone: 'success' };
  }
  return { label: 'Pending Payment', tone: 'neutral' };
}

function deriveTicketStatusLabel(booking: any): {
  label: string;
  tone: 'success' | 'warning' | 'danger' | 'neutral';
} {
  const s = booking?.status;
  if (s === 'TICKETED' && isEticketReady(booking)) {
    return { label: 'Ticketed', tone: 'success' };
  }
  if (s === 'PENDING_VERIFICATION' || s === 'TICKETING' || s === 'PAYMENT_CONFIRMED') {
    return { label: 'Ticket Pending', tone: 'warning' };
  }
  if (s === 'BOOKED' || s === 'PROCESSING') {
    return { label: 'Booking Pending', tone: 'warning' };
  }
  if (s === 'CANCELLED') {
    return { label: 'Cancelled', tone: 'danger' };
  }
  if (s === 'FAILED') {
    return { label: 'Booking Failed', tone: 'danger' };
  }
  return { label: 'Draft', tone: 'neutral' };
}

function badgeToneClass(tone: 'success' | 'warning' | 'danger' | 'neutral'): string {
  switch (tone) {
    case 'success':
      return 'bg-emerald-100 text-emerald-800 border-emerald-200';
    case 'warning':
      return 'bg-amber-100 text-amber-800 border-amber-200';
    case 'danger':
      return 'bg-rose-100 text-rose-800 border-rose-200';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200';
  }
}

export default function BookingConfirmationPage() {
  const params = useParams();
  const reference = params?.reference as string;
  const [booking, setBooking] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!reference) return;
    setLoading(true);
    apiClient
      .get(`/bookings/${encodeURIComponent(reference)}`)
      .then((res: any) => setBooking(unwrapData<any>(res, null)))
      .catch((err: any) =>
        setError(err?.message || 'Unable to load booking confirmation details.'),
      )
      .finally(() => setLoading(false));
  }, [reference]);

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="text-center space-y-3">
          <div className="w-10 h-10 border-4 border-brand-800 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm text-slate-600 font-medium">Loading booking confirmation...</p>
        </div>
      </div>
    );
  }

  if (error || !booking) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <Card className="max-w-md w-full text-center p-6 space-y-4">
          <AlertTriangle className="w-10 h-10 text-amber-600 mx-auto" />
          <h1 className="text-lg font-bold text-slate-900">Booking Confirmation Unavailable</h1>
          <p className="text-sm text-slate-600">{error || 'Booking record could not be found.'}</p>
          <div className="flex justify-center gap-3">
            <Link href="/dashboard">
              <Button>Return to Dashboard</Button>
            </Link>
          </div>
        </Card>
      </div>
    );
  }

  const ticketConfirmed = isEticketReady(booking);
  const paymentStatus = derivePaymentStatusLabel(booking);
  const ticketStatus = deriveTicketStatusLabel(booking);
  const currency = booking.currency || 'INR';

  return (
    <div className="min-h-screen bg-slate-50 py-8 px-4 sm:px-6 lg:px-8">
      <div className="max-w-5xl mx-auto space-y-6">
        {/* Status Hero Card */}
        <Card className="overflow-hidden border-slate-200 shadow-sm">
          <div
            className={`px-6 py-6 ${
              ticketConfirmed
                ? 'bg-emerald-900 text-white'
                : 'bg-slate-900 text-white'
            }`}
          >
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex items-start gap-4">
                <div
                  className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${
                    ticketConfirmed
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'bg-amber-500/20 text-amber-300'
                  }`}
                >
                  {ticketConfirmed ? (
                    <CheckCircle2 className="w-7 h-7" />
                  ) : (
                    <Clock className="w-7 h-7" />
                  )}
                </div>
                <div>
                  <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight">
                    {ticketConfirmed
                      ? 'Booking Confirmed & Ticket Issued'
                      : 'Booking Recorded · Ticket Pending Provider Confirmation'}
                  </h1>
                  <p className="text-xs sm:text-sm text-slate-200 mt-1">
                    {ticketConfirmed
                      ? 'Your airline PNR and e-ticket numbers have been confirmed by the provider.'
                      : 'Your payment/reservation is safely recorded. Final airline ticket issuance is awaiting provider confirmation or staging reconciliation.'}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Badge className={`border ${badgeToneClass(paymentStatus.tone)}`}>
                  Payment: {paymentStatus.label}
                </Badge>
                <Badge className={`border ${badgeToneClass(ticketStatus.tone)}`}>
                  Ticket: {ticketStatus.label}
                </Badge>
              </div>
            </div>
          </div>

          {/* Reference Bar */}
          <div className="px-6 py-4 bg-white grid grid-cols-2 sm:grid-cols-4 gap-4 border-b border-slate-100 text-xs">
            <div>
              <div className="text-slate-500 uppercase font-semibold text-[10px]">
                Booking Reference
              </div>
              <div className="font-mono font-bold text-slate-900 text-sm mt-0.5">
                {booking.bookingReference}
              </div>
            </div>
            <div>
              <div className="text-slate-500 uppercase font-semibold text-[10px]">
                {booking.tboReturnPnr ? 'Outbound / Return PNR' : 'Airline PNR'}
              </div>
              <div className="font-mono font-bold text-brand-800 text-sm mt-0.5">
                {ticketConfirmed
                  ? [booking.tboPnr, booking.tboReturnPnr].filter(Boolean).join(' / ') || 'Confirmed'
                  : 'Pending Issuance'}
              </div>
            </div>
            <div>
              <div className="text-slate-500 uppercase font-semibold text-[10px]">Booking Date</div>
              <div className="font-semibold text-slate-800 text-sm mt-0.5">
                {formatDate(booking.createdAt)}
              </div>
            </div>
            <div>
              <div className="text-slate-500 uppercase font-semibold text-[10px]">
                Total Payable
              </div>
              <div className="font-mono font-extrabold text-slate-900 text-sm mt-0.5">
                {formatCurrency(booking.totalSellingPrice, currency)}
              </div>
            </div>
          </div>

          {/* Primary Actions */}
          <div className="px-6 py-4 bg-slate-50 flex flex-wrap items-center justify-between gap-3 print:hidden">
            <div className="flex flex-wrap items-center gap-2.5">
              {ticketConfirmed && (
                <DownloadEticketButton booking={booking} />
              )}
              <Button variant="outline" size="sm" onClick={() => window.print()}>
                <Printer className="w-4 h-4 mr-1.5" />
                Print Ticket
              </Button>
              <Link href={`/bookings/${booking.bookingReference}`}>
                <Button variant="outline" size="sm">
                  <FileText className="w-4 h-4 mr-1.5" />
                  View Booking
                </Button>
              </Link>
            </div>
            <Link href="/dashboard">
              <Button variant="primary" size="sm">
                <LayoutDashboard className="w-4 h-4 mr-1.5" />
                Return to Dashboard
              </Button>
            </Link>
          </div>
        </Card>

        {!ticketConfirmed && (
          <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold">Ticket Issuance In Progress / Reconciliation Queued</div>
                <p className="mt-0.5 text-amber-800">
                  We never generate a confirmed e-ticket before the airline confirms PNR and ticket numbers.
                  If you need assistance, please reference <strong>{booking.bookingReference}</strong>.
                </p>
              </div>
            </div>
            <Link href="/support" className="shrink-0">
              <Button variant="outline" size="sm">
                <LifeBuoy className="w-4 h-4 mr-1.5" />
                Contact Support
              </Button>
            </Link>
          </div>
        )}

        {/* Complete Multi-Segment Flight Itinerary */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Complete Flight Itinerary</CardTitle>
          </CardHeader>
          <CardContent>
            <FlightSegmentsBreakdown segments={booking.segments} detailed />
          </CardContent>
        </Card>

        {/* Passengers & Ticket Numbers */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <Users className="w-4 h-4 text-brand-700" />
              <span>Passengers & Ticket Numbers</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead>
                  <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                    <th className="py-2 pr-3">Passenger</th>
                    <th className="py-2 px-3">Type</th>
                    <th className="py-2 px-3">Ticket Number</th>
                    <th className="py-2 pl-3">Baggage</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(booking.passengers || []).map((p: any, idx: number) => {
                    const matchedTicket = ticketConfirmed
                      ? booking.tickets?.find((t: any) => t.passengerId === p.id) ||
                        booking.tickets?.[idx]
                      : null;
                    return (
                      <tr key={p.id || idx}>
                        <td className="py-2.5 pr-3 font-semibold text-slate-900">
                          {p.title} {p.firstName} {p.lastName}
                        </td>
                        <td className="py-2.5 px-3 text-xs text-slate-600">{p.type}</td>
                        <td className="py-2.5 px-3 font-mono text-xs text-slate-800">
                          {matchedTicket?.ticketNumber || 'Pending Provider Confirmation'}
                        </td>
                        <td className="py-2.5 pl-3 text-xs text-slate-600">
                          <span className="inline-flex items-center gap-1">
                            <Luggage className="w-3.5 h-3.5 text-slate-400" />
                            {booking.segments?.[0]?.baggageAllowance || 'Per airline policy'}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
