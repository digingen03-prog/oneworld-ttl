'use client';

import React, { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { apiClient } from '@/lib/api-client';
import { formatCurrency, formatDate } from '@/lib/utils';
import { DownloadEticketButton } from '@/components/bookings/download-eticket-button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { AirlineLogo } from '@/components/flights/airline-logo';
import { FlightSegmentsBreakdown } from '@/components/flights/flight-segments-breakdown';
import {
  AlertTriangle,
  ArrowLeft,
  CalendarClock,
  CheckCircle2,
  Clock,
  FileText,
  Plane,
  RefreshCw,
  Search,
  ShieldAlert,
  Ticket,
  XCircle,
} from 'lucide-react';

interface PostBookingManagerProps {
  bookingReference: string;
}

type ActiveTab = 'overview' | 'cancel' | 'reschedule';

function statusBadgeVariant(status?: string): 'success' | 'danger' | 'warning' | 'default' {
  const s = (status || '').toUpperCase();
  if (['TICKETED', 'CONFIRMED', 'COMPLETED', 'ISSUED', 'SETTLED', 'RESOLVED'].includes(s)) {
    return 'success';
  }
  if (['CANCELLED', 'FAILED', 'REJECTED'].includes(s)) {
    return 'danger';
  }
  if (
    [
      'PENDING_VERIFICATION',
      'PENDING_ADMIN_ASSISTANCE',
      'PROCESSING',
      'PENDING',
      'IN_PROGRESS',
      'REQUESTED',
      'RECONCILIATION_REQUIRED',
      'OPEN',
    ].includes(s)
  ) {
    return 'warning';
  }
  return 'default';
}

export function PostBookingManager({ bookingReference }: PostBookingManagerProps) {
  const [booking, setBooking] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null,
  );

  // Cancellation state
  const [cancelEligibility, setCancelEligibility] = useState<any>(null);
  const [cancelLoading, setCancelLoading] = useState(false);
  const [selectedPaxIds, setSelectedPaxIds] = useState<string[]>([]);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelQuote, setCancelQuote] = useState<any>(null);
  const [ackCancel, setAckCancel] = useState(false);
  const [submittingCancel, setSubmittingCancel] = useState(false);

  // Reschedule state
  const [rescheduleEligibility, setRescheduleEligibility] = useState<any>(null);
  const [rescheduleDate, setRescheduleDate] = useState('');
  const [rescheduleSearchResults, setRescheduleSearchResults] = useState<any>(null);
  const [searchingAlternatives, setSearchingAlternatives] = useState(false);
  const [rescheduleQuote, setRescheduleQuote] = useState<any>(null);
  const [quotingChange, setQuotingChange] = useState(false);
  const [ackChange, setAckChange] = useState(false);
  const [confirmingChange, setConfirmingChange] = useState(false);

  // Schedule change decision state
  const [decisionNotes, setDecisionNotes] = useState('');
  const [submittingDecision, setSubmittingDecision] = useState<string | null>(null);
  const [confirmInvoluntaryCancelId, setConfirmInvoluntaryCancelId] = useState<string | null>(null);

  const navigateBackToBookings = () => {
    if (typeof window !== 'undefined' && window.history.length > 1) {
      window.history.back();
      return;
    }
    try {
      const raw = localStorage.getItem('oneworld_user');
      const u = raw ? JSON.parse(raw) : null;
      if (u?.role === 'SUPER_ADMIN') {
        window.location.href = '/admin/bookings';
      } else if (u?.businessAccountType === 'TRAVEL_AGENCY') {
        window.location.href = '/agency/bookings';
      } else if (u?.businessAccountType === 'CORPORATE') {
        window.location.href = '/corporate/bookings';
      } else {
        window.location.href = '/customer/bookings';
      }
    } catch {
      window.location.href = '/customer/bookings';
    }
  };

  const loadBooking = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res: any = await apiClient.get(`/bookings/${encodeURIComponent(bookingReference)}`);
      const data = res?.data || res;
      setBooking(data);
      if (data?.departureDate) {
        const nextDay = new Date(data.departureDate);
        nextDay.setDate(nextDay.getDate() + 1);
        const formatted = nextDay.toISOString().split('T')[0];
        setRescheduleDate((prev) => prev || formatted);
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to load booking details.');
    } finally {
      setLoading(false);
    }
  }, [bookingReference]);

  useEffect(() => {
    loadBooking();
  }, [loadBooking]);

  // Honor ?tab=cancel or ?tab=reschedule query parameter when linked from bookings tables
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const tabParam = new URLSearchParams(window.location.search).get('tab');
    if (tabParam === 'cancel' || tabParam === 'reschedule') {
      setActiveTab(tabParam);
    }
  }, []);

  const loadCancelEligibility = async () => {
    setCancelLoading(true);
    setFeedback(null);
    try {
      const res: any = await apiClient.get(
        `/bookings/${encodeURIComponent(bookingReference)}/cancellation/eligibility`,
      );
      const data = res?.data || res;
      setCancelEligibility(data);
      const cancellable = (data?.passengers || [])
        .filter((p: any) => p.cancellable)
        .map((p: any) => p.id);
      setSelectedPaxIds(cancellable);
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Failed to check cancellation eligibility.' });
    } finally {
      setCancelLoading(false);
    }
  };

  const loadRescheduleEligibility = async () => {
    setFeedback(null);
    try {
      const res: any = await apiClient.get(
        `/bookings/${encodeURIComponent(bookingReference)}/reschedule/eligibility`,
      );
      setRescheduleEligibility(res?.data || res);
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Failed to check reschedule eligibility.' });
    }
  };

  const handleTabChange = (tab: ActiveTab) => {
    setActiveTab(tab);
    setFeedback(null);
    if (tab === 'cancel' && !cancelEligibility) {
      loadCancelEligibility();
    }
    if (tab === 'reschedule' && !rescheduleEligibility) {
      loadRescheduleEligibility();
    }
  };

  const handleGetCancelQuote = async () => {
    setCancelLoading(true);
    setFeedback(null);
    try {
      const res: any = await apiClient.post(
        `/bookings/${encodeURIComponent(bookingReference)}/cancellation/quote`,
        {
          passengerIds: selectedPaxIds.length > 0 ? selectedPaxIds : undefined,
          cancellationType: cancelEligibility?.involuntaryWaiverEligible
            ? 'AIRLINE_CANCELLED'
            : 'VOLUNTARY',
          reason: cancelReason || undefined,
        },
      );
      setCancelQuote(res?.data || res);
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Unable to retrieve cancellation quote.' });
    } finally {
      setCancelLoading(false);
    }
  };

  const handleConfirmCancellation = async () => {
    if (!ackCancel) return;
    setSubmittingCancel(true);
    setFeedback(null);
    try {
      const res: any = await apiClient.post(
        `/bookings/${encodeURIComponent(bookingReference)}/cancellation/confirm`,
        {
          passengerIds: selectedPaxIds.length > 0 ? selectedPaxIds : undefined,
          cancellationType: cancelQuote?.involuntaryWaiverApplied
            ? 'AIRLINE_CANCELLED'
            : 'VOLUNTARY',
          reason: cancelReason || undefined,
          acknowledgeCharges: true,
        },
      );
      const data = res?.data || res;
      setFeedback({
        type: 'success',
        text:
          data?.message ||
          `Cancellation request ${data?.cancellationRequest?.reference || ''} recorded (${data?.cancellationRequest?.status || 'SUBMITTED'}).`,
      });
      setCancelQuote(null);
      setAckCancel(false);
      await loadBooking();
      await loadCancelEligibility();
      setActiveTab('overview');
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Cancellation request failed.' });
    } finally {
      setSubmittingCancel(false);
    }
  };

  const handleSearchAlternatives = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rescheduleDate) return;
    setSearchingAlternatives(true);
    setRescheduleQuote(null);
    setFeedback(null);
    try {
      const res: any = await apiClient.post(
        `/bookings/${encodeURIComponent(bookingReference)}/reschedule/search`,
        { departureDate: rescheduleDate },
      );
      setRescheduleSearchResults(res?.data || res);
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Unable to search alternative flights.' });
    } finally {
      setSearchingAlternatives(false);
    }
  };

  const handleQuoteAlternative = async (traceId: string, resultIndex: string) => {
    setQuotingChange(true);
    setFeedback(null);
    try {
      const res: any = await apiClient.post(
        `/bookings/${encodeURIComponent(bookingReference)}/reschedule/quote`,
        {
          traceId,
          resultIndex,
          changeScope: 'DATE_TIME',
        },
      );
      setRescheduleQuote(res?.data || res);
      setAckChange(false);
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Unable to quote selected flight.' });
    } finally {
      setQuotingChange(false);
    }
  };

  const handleConfirmFlightChange = async () => {
    const reqId = rescheduleQuote?.flightChangeRequest?.id;
    if (!reqId || !ackChange) return;
    setConfirmingChange(true);
    setFeedback(null);
    try {
      const res: any = await apiClient.post(
        `/bookings/${encodeURIComponent(bookingReference)}/reschedule/${encodeURIComponent(reqId)}/confirm`,
        {
          paymentMethod: booking?.businessAccount ? 'BUSINESS_WALLET' : 'ONLINE_GATEWAY',
          acknowledgeFareDifference: true,
        },
      );
      const data = res?.data || res;
      setFeedback({
        type: 'success',
        text:
          data?.message ||
          `Flight change request ${data?.flightChangeRequest?.reference || ''} submitted.`,
      });
      setRescheduleQuote(null);
      setRescheduleSearchResults(null);
      await loadBooking();
      setActiveTab('overview');
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Flight change confirmation failed.' });
    } finally {
      setConfirmingChange(false);
    }
  };

  const handleScheduleChangeDecision = async (
    scheduleChangeId: string,
    decision:
      | 'ACCEPT_REVISED'
      | 'REQUEST_ALTERNATIVE'
      | 'REQUEST_CANCELLATION_REFUND'
      | 'CONTACT_SUPPORT',
  ) => {
    setSubmittingDecision(`${scheduleChangeId}:${decision}`);
    setFeedback(null);
    try {
      await apiClient.post(
        `/bookings/${encodeURIComponent(bookingReference)}/schedule-changes/${encodeURIComponent(scheduleChangeId)}/decision`,
        {
          decision,
          notes: decisionNotes || undefined,
        },
      );
      setFeedback({
        type: 'success',
        text: `Your decision (${decision.replace(/_/g, ' ')}) has been recorded and forwarded to operations.`,
      });
      setDecisionNotes('');
      await loadBooking();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Could not submit your decision.' });
    } finally {
      setSubmittingDecision(null);
    }
  };

  if (loading) {
    return (
      <div className="max-w-5xl mx-auto p-6">
        <Card>
          <CardContent className="py-16 text-center text-sm text-slate-500">
            Loading booking details for <span className="font-mono font-bold">{bookingReference}</span>...
          </CardContent>
        </Card>
      </div>
    );
  }

  if (error || !booking) {
    return (
      <div className="max-w-3xl mx-auto p-6">
        <Card className="border-rose-200 bg-rose-50/50">
          <CardContent className="py-10 text-center space-y-4">
            <ShieldAlert className="w-8 h-8 text-rose-600 mx-auto" />
            <p className="text-sm font-semibold text-rose-800">{error || 'Booking not found.'}</p>
            <Button variant="outline" size="sm" onClick={navigateBackToBookings}>
              <ArrowLeft className="w-4 h-4 shrink-0" />
              <span>Go Back</span>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const scheduleChanges: any[] = Array.isArray(booking.scheduleChanges) ? booking.scheduleChanges : [];
  const cancellations: any[] = Array.isArray(booking.cancellationRequests)
    ? booking.cancellationRequests
    : [];
  const flightChanges: any[] = Array.isArray(booking.flightChangeRequests)
    ? booking.flightChangeRequests
    : [];
  const refunds: any[] = Array.isArray(booking.refunds) ? booking.refunds : [];
  const currency = booking.currency || 'INR';

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      {/* Top Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <button
            type="button"
            onClick={navigateBackToBookings}
            className="inline-flex items-center text-xs font-semibold text-slate-500 hover:text-slate-900 mb-1"
          >
            <ArrowLeft className="w-3.5 h-3.5 mr-1" />
            Back to Bookings
          </button>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 font-mono">
              {booking.bookingReference}
            </h1>
            <Badge variant={statusBadgeVariant(booking.status)}>Booking: {booking.status}</Badge>
            <Badge variant={statusBadgeVariant(booking.paymentStatus)}>
              Payment: {booking.paymentStatus || 'PENDING'}
            </Badge>
            <Badge variant={statusBadgeVariant(booking.ticketStatus)}>
              Ticket: {booking.ticketStatus || 'NOT_ISSUED'}
            </Badge>
          </div>
          <p className="text-xs text-slate-500">
            PNR: <span className="font-mono font-bold text-slate-800">{booking.tboPnr || 'Pending'}</span>
            {' · '}
            {booking.origin} → {booking.destination}
            {' · '}
            Travel Date: {formatDate(booking.departureDate || booking.createdAt)}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <DownloadEticketButton booking={booking} showPendingBadge={false} />
          <Button variant="outline" size="sm" onClick={loadBooking} disabled={loading}>
            <RefreshCw className={`w-4 h-4 shrink-0 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </Button>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`p-4 rounded-xl border text-xs font-medium flex items-start gap-2.5 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Airline Schedule Change / Cancellation Alert Banners */}
      {scheduleChanges.map((sc) => (
        <Card key={sc.id} className="border-amber-300 bg-amber-50/70 shadow-sm">
          <CardHeader className="pb-3 border-b border-amber-200/70">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-5 h-5 text-amber-700" />
                <CardTitle className="text-sm font-bold text-amber-950">
                  {sc.changeType === 'AIRLINE_CANCELLATION'
                    ? 'Airline Cancelled Your Flight — Involuntary Waiver Eligible'
                    : `Airline Schedule Change Detected (${sc.changeType.replace(/_/g, ' ')})`}
                </CardTitle>
              </div>
              <div className="flex items-center gap-2">
                <Badge variant={statusBadgeVariant(sc.adminStatus)}>Case: {sc.adminStatus}</Badge>
                <Badge variant="warning">Decision: {sc.customerDecision}</Badge>
              </div>
            </div>
          </CardHeader>
          <CardContent className="pt-4 space-y-4 text-xs">
            {sc.involuntaryWaiverEligible && (
              <p className="text-amber-900 bg-amber-100/80 border border-amber-200 rounded-lg px-3 py-2 font-medium">
                This disruption was initiated by the airline. Voluntary cancellation penalties are waived under airline involuntary disruption rules.
              </p>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="bg-white rounded-lg border border-amber-200 p-3 space-y-1.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Original Scheduled Itinerary
                </p>
                {(Array.isArray(sc.originalItinerary) ? sc.originalItinerary : []).map(
                  (seg: any, idx: number) => (
                    <div key={idx} className="text-slate-800">
                      <span className="font-bold">
                        {seg.airlineCode} {seg.flightNumber}
                      </span>{' '}
                      ({seg.originAirport} → {seg.destinationAirport})
                      <div className="text-[11px] text-slate-500">
                        Dep: {seg.departureTime ? new Date(seg.departureTime).toLocaleString() : '—'}
                      </div>
                    </div>
                  ),
                )}
              </div>

              <div className="bg-white rounded-lg border border-amber-200 p-3 space-y-1.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Updated Airline Itinerary
                </p>
                {Array.isArray(sc.updatedItinerary) && sc.updatedItinerary.length > 0 ? (
                  sc.updatedItinerary.map((seg: any, idx: number) => (
                    <div key={idx} className="text-slate-900">
                      <span className="font-bold">
                        {seg.airlineCode} {seg.flightNumber}
                      </span>{' '}
                      ({seg.originAirport} → {seg.destinationAirport})
                      <div className="text-[11px] text-amber-800 font-semibold">
                        Dep: {seg.departureTime ? new Date(seg.departureTime).toLocaleString() : '—'}
                      </div>
                    </div>
                  ))
                ) : (
                  <p className="text-rose-700 font-semibold">
                    Flight cancelled by airline (no active operating segment).
                  </p>
                )}
              </div>
            </div>

            {sc.customerDecision === 'PENDING' && (
              <div className="space-y-3 pt-2 border-t border-amber-200/80">
                <input
                  type="text"
                  value={decisionNotes}
                  onChange={(e) => setDecisionNotes(e.target.value)}
                  placeholder="Optional notes or preferred alternative flight timing..."
                  className="w-full px-3 py-2 text-xs bg-white border border-amber-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-500/20"
                />
                <div className="flex flex-wrap gap-2">
                  {sc.changeType !== 'AIRLINE_CANCELLATION' && (
                    <Button
                      size="sm"
                      disabled={Boolean(submittingDecision)}
                      onClick={() => handleScheduleChangeDecision(sc.id, 'ACCEPT_REVISED')}
                    >
                      Accept Revised Schedule
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={Boolean(submittingDecision)}
                    onClick={() => handleScheduleChangeDecision(sc.id, 'REQUEST_ALTERNATIVE')}
                  >
                    Request Alternative Flight
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="border-rose-300 text-rose-700 hover:bg-rose-50"
                    isLoading={submittingDecision === `${sc.id}:REQUEST_CANCELLATION_REFUND`}
                    disabled={Boolean(submittingDecision)}
                    onClick={() => setConfirmInvoluntaryCancelId(sc.id)}
                  >
                    Request Involuntary Cancellation &amp; Refund
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={Boolean(submittingDecision)}
                    onClick={() => handleScheduleChangeDecision(sc.id, 'CONTACT_SUPPORT')}
                  >
                    Contact Support
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      ))}

      {/* Navigation Tabs */}
      <div className="flex overflow-x-auto border-b border-slate-200 gap-2">
        {[
          { id: 'overview' as const, label: 'Itinerary, Tickets & Refund Tracker', icon: Ticket },
          { id: 'cancel' as const, label: 'Cancel Flight', icon: XCircle },
          { id: 'reschedule' as const, label: 'Reschedule / Change Flight', icon: CalendarClock },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => handleTabChange(tab.id)}
              className={`flex items-center gap-2 whitespace-nowrap shrink-0 px-4 py-2.5 text-xs font-bold border-b-2 transition-colors ${
                active
                  ? 'border-brand-700 text-brand-800'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: OVERVIEW & TRACKERS */}
      {activeTab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-6">
            {/* Current Flight Segments */}
            <Card>
              <CardHeader className="border-b border-slate-100 pb-3">
                <CardTitle className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Plane className="w-4 h-4 text-brand-700" />
                  Current Itinerary
                </CardTitle>
              </CardHeader>
              <CardContent className="pt-4">
                <FlightSegmentsBreakdown segments={booking.segments || []} />
              </CardContent>
            </Card>

            {/* Original Itinerary Snapshot if changed */}
            {Array.isArray(booking.originalItinerarySnapshot) &&
              booking.originalItinerarySnapshot.length > 0 &&
              (scheduleChanges.length > 0 || flightChanges.length > 0) && (
                <Card className="border-slate-200 bg-slate-50/50">
                  <CardHeader className="border-b border-slate-200/70 pb-3">
                    <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-600">
                      Original Booked Itinerary (Preserved Record)
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="pt-4 space-y-2 text-xs">
                    {booking.originalItinerarySnapshot.map((seg: any, idx: number) => (
                      <div
                        key={idx}
                        className="flex flex-wrap items-center justify-between bg-white p-3 rounded-lg border border-slate-200"
                      >
                        <span className="font-bold text-slate-800">
                          {seg.airlineCode} {seg.flightNumber} · {seg.originAirport} →{' '}
                          {seg.destinationAirport}
                        </span>
                        <span className="text-slate-500">
                          {seg.departureTime ? new Date(seg.departureTime).toLocaleString() : '—'}
                        </span>
                      </div>
                    ))}
                  </CardContent>
                </Card>
              )}

            {/* Passengers & Tickets */}
            <Card>
              <CardHeader className="border-b border-slate-100 pb-3">
                <CardTitle className="text-sm font-bold text-slate-900">
                  Passengers & E-Ticket History
                </CardTitle>
              </CardHeader>
              <CardContent className="pt-4 space-y-2.5 text-xs">
                {(booking.passengers || []).map((p: any) => {
                  const paxTickets = (booking.tickets || []).filter(
                    (t: any) => t.passengerId === p.id,
                  );
                  return (
                    <div
                      key={p.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-lg bg-slate-50 border border-slate-200"
                    >
                      <div>
                        <p className="font-bold text-slate-900">
                          {p.title} {p.firstName} {p.lastName}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {p.type} · DOB {p.dateOfBirth}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {paxTickets.length === 0 ? (
                          <Badge variant="default">Pending Issue</Badge>
                        ) : (
                          paxTickets.map((t: any, i: number) => (
                            <Badge key={i} variant={statusBadgeVariant(t.status)}>
                              {t.ticketNumber} ({t.status})
                            </Badge>
                          ))
                        )}
                      </div>
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          </div>

          {/* Right Column: Customer Invoice & Separate Post-Booking Status Trackers */}
          <div className="space-y-6">
            <Card>
              <CardHeader className="border-b border-slate-100 pb-3">
                <CardTitle className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <FileText className="w-4 h-4 text-brand-700" />
                  Fare & Invoice Summary
                </CardTitle>
              </CardHeader>
              <CardContent className="pt-4 space-y-2 text-xs">
                <div className="flex justify-between text-slate-600">
                  <span>Base Fare</span>
                  <span className="font-semibold text-slate-900">
                    {formatCurrency(booking.invoiceSummary?.taxableAmount || 0, currency)}
                  </span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Taxes & Fees</span>
                  <span className="font-semibold text-slate-900">
                    {formatCurrency(booking.invoiceSummary?.taxesAndFees || 0, currency)}
                  </span>
                </div>
                <div className="flex justify-between pt-2 border-t border-slate-200 font-bold text-sm text-slate-900">
                  <span>Total Paid</span>
                  <span>{formatCurrency(booking.totalSellingPrice || 0, currency)}</span>
                </div>
              </CardContent>
            </Card>

            {/* Cancellation Requests Tracker */}
            <Card>
              <CardHeader className="border-b border-slate-100 pb-3">
                <CardTitle className="text-sm font-bold text-slate-900">
                  Cancellation Status Tracker
                </CardTitle>
              </CardHeader>
              <CardContent className="pt-4 space-y-3 text-xs">
                {cancellations.length === 0 ? (
                  <p className="text-slate-500">No cancellation requests submitted.</p>
                ) : (
                  cancellations.map((c) => (
                    <div key={c.id} className="p-3 rounded-lg border border-slate-200 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="font-mono font-bold text-slate-900">{c.reference}</span>
                        <Badge variant={statusBadgeVariant(c.status)}>{c.status}</Badge>
                      </div>
                      <p className="text-[11px] text-slate-600">
                        {c.isPartial ? 'Partial Cancellation' : 'Full Cancellation'} ·{' '}
                        {c.cancellationType}
                      </p>
                      <div className="flex justify-between text-[11px]">
                        <span className="text-slate-500">Est. / Confirmed Refund:</span>
                        <span className="font-bold text-emerald-700">
                          {formatCurrency(
                            c.confirmedCustomerRefund ?? c.estimatedRefundAmount ?? 0,
                            c.currency || currency,
                          )}
                        </span>
                      </div>
                      {c.providerRemarks && (
                        <p className="text-[11px] text-slate-500 bg-slate-50 p-2 rounded">
                          {c.providerRemarks}
                        </p>
                      )}
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            {/* Refund Status Tracker (Tracked Separately!) */}
            <Card>
              <CardHeader className="border-b border-slate-100 pb-3">
                <CardTitle className="text-sm font-bold text-slate-900">
                  Refund Status Tracker
                </CardTitle>
              </CardHeader>
              <CardContent className="pt-4 space-y-3 text-xs">
                {refunds.length === 0 ? (
                  <p className="text-slate-500">No refunds issued or pending.</p>
                ) : (
                  refunds.map((r) => (
                    <div key={r.id} className="p-3 rounded-lg border border-slate-200 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="font-mono font-bold text-slate-900">{r.reference}</span>
                        <Badge variant={statusBadgeVariant(r.status)}>{r.status}</Badge>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500">Refund Amount:</span>
                        <span className="font-bold text-emerald-700">
                          {formatCurrency(r.amount, r.currency || currency)}
                        </span>
                      </div>
                      <div className="flex justify-between text-[11px]">
                        <span className="text-slate-500">Destination:</span>
                        <span className="font-semibold text-slate-700">
                          {r.destination === 'BUSINESS_WALLET'
                            ? 'Business Wallet'
                            : 'Original Payment Method'}
                        </span>
                      </div>
                      {r.processedAt && (
                        <p className="text-[10px] text-slate-400">
                          Settled: {new Date(r.processedAt).toLocaleString()}
                        </p>
                      )}
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            {/* Flight Change Requests Tracker */}
            {flightChanges.length > 0 && (
              <Card>
                <CardHeader className="border-b border-slate-100 pb-3">
                  <CardTitle className="text-sm font-bold text-slate-900">
                    Flight Reschedule Requests
                  </CardTitle>
                </CardHeader>
                <CardContent className="pt-4 space-y-3 text-xs">
                  {flightChanges.map((fc) => (
                    <div key={fc.id} className="p-3 rounded-lg border border-slate-200 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="font-mono font-bold text-slate-900">{fc.reference}</span>
                        <Badge variant={statusBadgeVariant(fc.status)}>{fc.status}</Badge>
                      </div>
                      <div className="flex justify-between text-[11px]">
                        <span className="text-slate-500">New Fare:</span>
                        <span className="font-semibold">
                          {formatCurrency(fc.newSellingPrice, fc.currency || currency)}
                        </span>
                      </div>
                      {fc.amountPayable > 0 && (
                        <div className="flex justify-between text-[11px]">
                          <span className="text-slate-500">Fare Difference Paid:</span>
                          <span className="font-bold text-slate-900">
                            {formatCurrency(fc.amountPayable, fc.currency || currency)}
                          </span>
                        </div>
                      )}
                      {fc.refundDue > 0 && (
                        <div className="flex justify-between text-[11px]">
                          <span className="text-slate-500">Refund Due:</span>
                          <span className="font-bold text-emerald-700">
                            {formatCurrency(fc.refundDue, fc.currency || currency)}
                          </span>
                        </div>
                      )}
                      {fc.providerRemarks && (
                        <p className="text-[11px] text-slate-500 bg-slate-50 p-2 rounded">
                          {fc.providerRemarks}
                        </p>
                      )}
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: CANCEL FLIGHT */}
      {activeTab === 'cancel' && (
        <Card>
          <CardHeader className="border-b border-slate-100 pb-4">
            <CardTitle className="text-base font-bold text-slate-900">
              Flight Cancellation & Refund Quotation
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-5 space-y-5 text-xs">
            {cancelLoading && !cancelEligibility ? (
              <p className="text-slate-500">Checking cancellation eligibility and airline rules...</p>
            ) : !cancelEligibility?.eligible ? (
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                <p className="font-bold text-slate-800">
                  This booking is not currently eligible for online cancellation:
                </p>
                <ul className="list-disc pl-5 text-slate-600 space-y-1">
                  {(cancelEligibility?.reasons || ['Ineligible booking status']).map(
                    (r: string, idx: number) => (
                      <li key={idx}>{r}</li>
                    ),
                  )}
                </ul>
              </div>
            ) : (
              <>
                {/* Airline Rules Box */}
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                  <p className="font-bold text-slate-800">Applicable Airline Cancellation Rules</p>
                  <p className="text-slate-600 leading-relaxed">
                    {cancelEligibility.airlineRulesSummary}
                  </p>
                  {cancelEligibility.involuntaryWaiverEligible && (
                    <p className="text-emerald-700 font-semibold pt-1">
                      Airline disruption waiver detected: voluntary cancellation penalties will not be deducted.
                    </p>
                  )}
                </div>

                {/* Passenger Selection */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <p className="font-bold text-slate-900">Passengers to Cancel</p>
                    <span className="text-[11px] text-slate-500">
                      {cancelEligibility.partialCancellationAllowed
                        ? 'Partial cancellation supported by carrier'
                        : 'Full booking cancellation required by carrier'}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {(cancelEligibility.passengers || []).map((p: any) => {
                      const checked = selectedPaxIds.includes(p.id);
                      return (
                        <label
                          key={p.id}
                          className={`flex items-center justify-between p-3 rounded-lg border cursor-pointer ${
                            checked
                              ? 'border-brand-600 bg-brand-50/40'
                              : 'border-slate-200 bg-white'
                          }`}
                        >
                          <div className="flex items-center gap-2.5">
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={!cancelEligibility.partialCancellationAllowed || !p.cancellable}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setSelectedPaxIds((prev) => Array.from(new Set([...prev, p.id])));
                                } else {
                                  setSelectedPaxIds((prev) => prev.filter((id) => id !== p.id));
                                }
                                setCancelQuote(null);
                              }}
                              className="rounded border-slate-300"
                            />
                            <div>
                              <p className="font-bold text-slate-900">{p.name}</p>
                              <p className="text-[11px] text-slate-500">
                                {p.ticketNumber || 'Issued Ticket'} ({p.ticketStatus || 'ACTIVE'})
                              </p>
                            </div>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="font-semibold text-slate-700 block">
                    Cancellation Reason (Optional)
                  </label>
                  <input
                    type="text"
                    value={cancelReason}
                    onChange={(e) => setCancelReason(e.target.value)}
                    placeholder="Change of travel plans, medical reason, etc."
                    className="w-full max-w-md px-3 py-2 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-brand-500/20"
                  />
                </div>

                <div>
                  <Button
                    type="button"
                    onClick={handleGetCancelQuote}
                    disabled={cancelLoading || selectedPaxIds.length === 0}
                  >
                    {cancelLoading ? 'Fetching Cancellation Charges...' : 'Review Cancellation Charges & Refund'}
                  </Button>
                </div>

                {/* Quote Breakdown */}
                {cancelQuote && (
                  <div className="p-5 rounded-xl border border-slate-200 bg-slate-50 space-y-4">
                    <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                      <h4 className="font-bold text-sm text-slate-900">
                        Cancellation Charges & Estimated Refund Breakdown
                      </h4>
                      <Badge variant="default">{cancelQuote.quoteSource}</Badge>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div className="flex justify-between p-2.5 bg-white rounded-lg border border-slate-200">
                        <span className="text-slate-600">Original Customer Fare</span>
                        <span className="font-bold text-slate-900">
                          {formatCurrency(cancelQuote.originalSellingPrice, cancelQuote.currency)}
                        </span>
                      </div>
                      <div className="flex justify-between p-2.5 bg-white rounded-lg border border-slate-200">
                        <span className="text-slate-600">Airline Cancellation Penalty</span>
                        <span className="font-bold text-rose-700">
                          - {formatCurrency(cancelQuote.airlineCancellationPenalty, cancelQuote.currency)}
                        </span>
                      </div>
                      <div className="flex justify-between p-2.5 bg-white rounded-lg border border-slate-200">
                        <span className="text-slate-600">Provider Charges</span>
                        <span className="font-bold text-slate-900">
                          {formatCurrency(cancelQuote.providerCancellationCharges, cancelQuote.currency)}
                        </span>
                      </div>
                      <div className="flex justify-between p-2.5 bg-white rounded-lg border border-slate-200">
                        <span className="text-slate-600">Refundable Taxes & Fees</span>
                        <span className="font-bold text-slate-900">
                          {formatCurrency(cancelQuote.refundableTaxesAndFees, cancelQuote.currency)}
                        </span>
                      </div>
                      <div className="flex justify-between p-2.5 bg-white rounded-lg border border-slate-200">
                        <span className="text-slate-600">Non-Refundable Charges</span>
                        <span className="font-bold text-slate-900">
                          {formatCurrency(cancelQuote.nonRefundableCharges, cancelQuote.currency)}
                        </span>
                      </div>
                      <div className="flex justify-between p-2.5 bg-emerald-50 rounded-lg border border-emerald-200">
                        <span className="font-bold text-emerald-900">Estimated Customer Refund</span>
                        <span className="font-extrabold text-emerald-800 text-sm">
                          {formatCurrency(cancelQuote.estimatedCustomerRefund, cancelQuote.currency)}
                        </span>
                      </div>
                    </div>

                    <label className="flex items-start gap-2.5 pt-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={ackCancel}
                        onChange={(e) => setAckCancel(e.target.checked)}
                        className="mt-0.5 rounded border-slate-300"
                      />
                      <span className="text-slate-700">
                        I have reviewed the airline cancellation charges and confirm that I want to
                        submit this cancellation request. Refunds are processed to the{' '}
                        {booking.businessAccount ? 'business wallet' : 'original payment method'} once
                        confirmed by the airline.
                      </span>
                    </label>

                    <div className="flex items-center gap-3">
                      <Button
                        type="button"
                        className="bg-rose-700 hover:bg-rose-800 text-white"
                        disabled={!ackCancel || submittingCancel}
                        onClick={handleConfirmCancellation}
                      >
                        {submittingCancel ? 'Submitting Cancellation...' : 'Confirm Cancellation Request'}
                      </Button>
                    </div>
                  </div>
                )}
              </>
            )}
          </CardContent>
        </Card>
      )}

      {/* TAB 3: RESCHEDULE / CHANGE FLIGHT */}
      {activeTab === 'reschedule' && (
        <Card>
          <CardHeader className="border-b border-slate-100 pb-4">
            <CardTitle className="text-base font-bold text-slate-900">
              Reschedule Flight / Date & Time Change
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-5 space-y-5 text-xs">
            {rescheduleEligibility && !rescheduleEligibility.eligible ? (
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                <p className="font-bold text-slate-800">
                  This booking is not eligible for rescheduling:
                </p>
                <ul className="list-disc pl-5 text-slate-600 space-y-1">
                  {(rescheduleEligibility.reasons || []).map((r: string, i: number) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>
              </div>
            ) : (
              <>
                <form
                  onSubmit={handleSearchAlternatives}
                  className="flex flex-col sm:flex-row items-end gap-3 p-4 rounded-xl bg-slate-50 border border-slate-200"
                >
                  <div className="flex-1 w-full">
                    <label className="block font-bold text-slate-700 mb-1">
                      Select New Departure Date ({booking.origin} → {booking.destination})
                    </label>
                    <input
                      type="date"
                      required
                      min={new Date().toISOString().split('T')[0]}
                      value={rescheduleDate}
                      onChange={(e) => setRescheduleDate(e.target.value)}
                      className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs"
                    />
                  </div>
                  <Button type="submit" isLoading={searchingAlternatives} className="w-full sm:w-auto">
                    {!searchingAlternatives && <Search className="w-4 h-4 shrink-0" />}
                    <span>{searchingAlternatives ? 'Searching...' : 'Search Alternative Flights'}</span>
                  </Button>
                </form>

                {/* Revalidated Quote Panel */}
                {rescheduleQuote && (
                  <div className="p-5 rounded-xl border border-brand-200 bg-brand-50/40 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-brand-200/70 pb-3">
                      <h4 className="font-bold text-sm text-slate-900">
                        Revalidated Flight Change Quotation ({rescheduleQuote.flightChangeRequest?.reference})
                      </h4>
                      <span className="text-[11px] font-semibold text-slate-600 flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5" />
                        Quote valid until{' '}
                        {rescheduleQuote.quoteBreakdown?.quoteExpiresAt
                          ? new Date(rescheduleQuote.quoteBreakdown.quoteExpiresAt).toLocaleTimeString()
                          : '15 min'}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <div className="p-3 bg-white rounded-lg border border-slate-200">
                        <p className="text-[10px] uppercase text-slate-500 font-bold">Original Fare</p>
                        <p className="font-bold text-slate-900 mt-1">
                          {formatCurrency(
                            rescheduleQuote.quoteBreakdown?.originalCustomerFare || 0,
                            currency,
                          )}
                        </p>
                      </div>
                      <div className="p-3 bg-white rounded-lg border border-slate-200">
                        <p className="text-[10px] uppercase text-slate-500 font-bold">New Flight Fare</p>
                        <p className="font-bold text-slate-900 mt-1">
                          {formatCurrency(
                            rescheduleQuote.quoteBreakdown?.newCustomerSellingPrice || 0,
                            currency,
                          )}
                        </p>
                      </div>
                      <div className="p-3 bg-white rounded-lg border border-slate-200">
                        <p className="text-[10px] uppercase text-slate-500 font-bold">Change Penalty</p>
                        <p className="font-bold text-slate-900 mt-1">
                          {formatCurrency(
                            rescheduleQuote.quoteBreakdown?.airlineChangePenalty || 0,
                            currency,
                          )}
                        </p>
                      </div>
                      <div className="p-3 bg-white rounded-lg border border-brand-300">
                        <p className="text-[10px] uppercase text-brand-700 font-bold">
                          {rescheduleQuote.quoteBreakdown?.refundDue > 0
                            ? 'Estimated Refund Due'
                            : 'Total Payable Difference'}
                        </p>
                        <p className="font-extrabold text-brand-900 text-sm mt-1">
                          {formatCurrency(
                            rescheduleQuote.quoteBreakdown?.refundDue > 0
                              ? rescheduleQuote.quoteBreakdown.refundDue
                              : rescheduleQuote.quoteBreakdown?.amountPayable || 0,
                            currency,
                          )}
                        </p>
                      </div>
                    </div>

                    <label className="flex items-start gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={ackChange}
                        onChange={(e) => setAckChange(e.target.checked)}
                        className="mt-0.5 rounded border-slate-300"
                      />
                      <span className="text-slate-700">
                        I confirm the fare difference and airline rescheduling terms. Reissuance is
                        finalized upon airline/provider verification, after which an updated e-ticket
                        will be issued.
                      </span>
                    </label>

                    <Button
                      type="button"
                      disabled={!ackChange || confirmingChange}
                      onClick={handleConfirmFlightChange}
                    >
                      {confirmingChange ? 'Submitting Change Request...' : 'Confirm Flight Reschedule'}
                    </Button>
                  </div>
                )}

                {/* Search Results List */}
                {rescheduleSearchResults && (
                  <div className="space-y-3">
                    <p className="font-bold text-slate-800">
                      Available Alternative Flights ({rescheduleSearchResults.resultsCount || 0})
                    </p>
                    {(rescheduleSearchResults.itineraries || []).slice(0, 10).map((it: any) => (
                      <div
                        key={it.resultIndex}
                        className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl border border-slate-200 hover:border-brand-300 bg-white transition-colors"
                      >
                        <div className="flex items-center gap-3">
                          <AirlineLogo
                            airlineCode={it.airlineCode}
                            airlineName={it.airlineName}
                            size="sm"
                          />
                          <div>
                            <p className="font-bold text-slate-900">
                              {it.airlineName} ({it.airlineCode} {it.flightNumber})
                            </p>
                            <p className="text-[11px] text-slate-600">
                              {it.departure?.airport}{' '}
                              {it.departure?.time
                                ? new Date(it.departure.time).toLocaleTimeString([], {
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  })
                                : ''}{' '}
                              → {it.arrival?.airport}{' '}
                              {it.arrival?.time
                                ? new Date(it.arrival.time).toLocaleTimeString([], {
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  })
                                : ''}{' '}
                              · {it.stops === 0 ? 'Non-stop' : `${it.stops} stop(s)`}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center justify-between sm:justify-end gap-4">
                          <div className="text-right">
                            <p className="font-bold text-slate-900">
                              {formatCurrency(it.fare?.totalSellingPrice || 0, currency)}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {it.estimatedChangeSummary?.estimatedAmountPayable > 0
                                ? `+${formatCurrency(it.estimatedChangeSummary.estimatedAmountPayable, currency)} diff`
                                : it.estimatedChangeSummary?.estimatedRefundDue > 0
                                  ? `${formatCurrency(it.estimatedChangeSummary.estimatedRefundDue, currency)} refund est.`
                                  : 'No fare difference'}
                            </p>
                          </div>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={quotingChange}
                            onClick={() => handleQuoteAlternative(it.traceId, it.resultIndex)}
                          >
                            {quotingChange ? 'Quoting...' : 'Select & Quote'}
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </CardContent>
        </Card>
      )}

      <ConfirmDialog
        open={Boolean(confirmInvoluntaryCancelId)}
        title="Request Involuntary Cancellation & Refund?"
        description="This submits an involuntary cancellation request with the airline due to the schedule change. Our operations desk will verify the waiver and process your refund."
        confirmLabel="Submit Cancellation Request"
        variant="destructive"
        isLoading={Boolean(
          confirmInvoluntaryCancelId &&
            submittingDecision === `${confirmInvoluntaryCancelId}:REQUEST_CANCELLATION_REFUND`,
        )}
        onConfirm={async () => {
          if (!confirmInvoluntaryCancelId) return;
          const id = confirmInvoluntaryCancelId;
          await handleScheduleChangeDecision(id, 'REQUEST_CANCELLATION_REFUND');
          setConfirmInvoluntaryCancelId(null);
        }}
        onCancel={() => setConfirmInvoluntaryCancelId(null)}
      />
    </div>
  );
}
