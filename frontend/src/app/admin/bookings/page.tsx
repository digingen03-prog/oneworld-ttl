'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import {
  Plane,
  RefreshCw,
  Search,
  CheckCircle2,
  AlertCircle,
  X,
  FileText,
  ShieldCheck,
  Building2,
  Calendar,
  User,
  Ticket,
  MoreVertical,
  XCircle,
  CalendarClock,
} from 'lucide-react';
import { formatCurrency, formatDate, safeArray } from '@/lib/utils';
import { apiClient } from '@/lib/api-client';
import { AirlineLogo } from '@/components/flights/airline-logo';
import { FlightSegmentsBreakdown } from '@/components/flights/flight-segments-breakdown';
import { DownloadEticketButton } from '@/components/bookings/download-eticket-button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';

export default function AdminBookingsPage() {
  const [bookings, setBookings] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedBooking, setSelectedBooking] = useState<any>(null);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [cancelTarget, setCancelTarget] = useState<{ id: string; ref: string } | null>(null);
  const [openMenu, setOpenMenu] = useState<{
    booking: any;
    top: number;
    left: number;
  } | null>(null);

  useEffect(() => {
    if (!openMenu) return;
    const handleClose = () => setOpenMenu(null);
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenu(null);
    };
    window.addEventListener('click', handleClose);
    window.addEventListener('scroll', handleClose, true);
    window.addEventListener('resize', handleClose);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('click', handleClose);
      window.removeEventListener('scroll', handleClose, true);
      window.removeEventListener('resize', handleClose);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [openMenu]);

  const handleToggleRowMenu = (e: React.MouseEvent<HTMLButtonElement>, booking: any) => {
    e.stopPropagation();
    if (openMenu?.booking?.id === booking.id) {
      setOpenMenu(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const menuWidth = 200;
    const menuHeight = 190;
    const openUpwards = window.innerHeight - rect.bottom < menuHeight + 16;
    const top = openUpwards ? Math.max(12, rect.top - menuHeight - 6) : rect.bottom + 6;
    const left = Math.max(12, Math.min(window.innerWidth - menuWidth - 12, rect.right - menuWidth));
    setOpenMenu({ booking, top, left });
  };

  const fetchBookings = async () => {
    setIsLoading(true);
    try {
      const data: any = await apiClient.get('/bookings');
      setBookings(safeArray(data));
    } catch (err: any) {
      console.error('Failed to load bookings', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchBookings();
  }, []);

  const handleReconcile = async (bookingId: string, ref?: string) => {
    setActionLoading(bookingId);
    setFeedback(null);
    try {
      await apiClient.post(`/bookings/${bookingId}/reconcile`, {});
      await fetchBookings();
      window.dispatchEvent(new Event('oneworld-wallet-updated'));
      setFeedback({
        type: 'success',
        text: `Booking ${ref || bookingId} status reconciled with airline provider.`,
      });
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err.message || 'Reconciliation failed.',
      });
    } finally {
      setActionLoading(null);
    }
  };

  const handleConfirmCancelDraft = async () => {
    if (!cancelTarget) return;
    setActionLoading(cancelTarget.id);
    setFeedback(null);
    try {
      await apiClient.post(`/bookings/${cancelTarget.id}/cancel`, { reason: 'Admin cancelled' });
      await fetchBookings();
      window.dispatchEvent(new Event('oneworld-wallet-updated'));
      setFeedback({
        type: 'success',
        text: `Booking ${cancelTarget.ref} cancelled successfully.`,
      });
      setCancelTarget(null);
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err.message || 'Failed to cancel booking.',
      });
    } finally {
      setActionLoading(null);
    }
  };

  const filteredBookings = bookings.filter((b) => {
    const matchesStatus = statusFilter === 'ALL' || b.status === statusFilter;
    const q = searchQuery.toLowerCase();
    const matchesSearch =
      !searchQuery ||
      b.bookingReference?.toLowerCase().includes(q) ||
      b.tboPnr?.toLowerCase().includes(q) ||
      b.businessAccount?.name?.toLowerCase().includes(q) ||
      b.origin?.toLowerCase().includes(q) ||
      b.destination?.toLowerCase().includes(q);
    return matchesStatus && matchesSearch;
  });

  // Calculate metrics
  const totalVolume = bookings.reduce((sum, b) => sum + (b.totalSellingPrice || 0), 0);
  const totalMarkup = bookings.reduce((sum, b) => {
    const providerFare = (b.priceBreakdown?.providerBaseFare || 0) + (b.priceBreakdown?.taxes || 0);
    const markup = (b.totalSellingPrice || 0) - providerFare;
    return sum + (markup > 0 ? markup : 0);
  }, 0);
  const ticketedCount = bookings.filter((b) => b.status === 'TICKETED' || b.status === 'CONFIRMED').length;

  return (
    <div className="space-y-8">
      {/* Title & Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">All Flight Bookings</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Monitor real-time bookings, provider ticketing, fare breakdowns, and markup revenues across all accounts.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={fetchBookings} disabled={isLoading}>
          <RefreshCw className={`w-4 h-4 mr-1.5 ${isLoading ? 'animate-spin' : ''}`} />
          Refresh
        </Button>
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center justify-between gap-3 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Dismiss message"
            className="p-1 rounded-md hover:bg-black/5 shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
        <Card className="p-6 bg-white shadow-sm">
          <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
            Total Bookings
          </span>
          <div className="text-3xl font-extrabold text-slate-900 mt-2">{bookings.length}</div>
          <p className="text-xs text-slate-400 mt-2">All reservation records</p>
        </Card>

        <Card className="p-6 border-l-4 border-l-emerald-600 bg-white shadow-sm">
          <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
            Confirmed / Ticketed
          </span>
          <div className="text-3xl font-extrabold text-emerald-700 mt-2">{ticketedCount}</div>
          <p className="text-xs text-slate-400 mt-2">Issued with PNR</p>
        </Card>

        <Card className="p-6 bg-white shadow-sm">
          <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
            Gross Selling Volume
          </span>
          <div className="text-3xl font-extrabold text-slate-900 mt-2">
            {formatCurrency(totalVolume, 'INR')}
          </div>
          <p className="text-xs text-slate-400 mt-2">Total customer ticket value</p>
        </Card>

        <Card className="p-6 border-l-4 border-l-brand-600 bg-white shadow-sm">
          <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
            Gross Markup Revenue
          </span>
          <div className="text-3xl font-extrabold text-brand-800 mt-2">
            {formatCurrency(totalMarkup, 'INR')}
          </div>
          <p className="text-xs text-slate-400 mt-2">One World gross margin</p>
        </Card>
      </div>

      {/* Search & Status Filters */}
      <Card className="shadow-sm">
        <CardHeader className="border-b border-slate-100 pb-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 absolute left-3 top-3 text-slate-400" />
              <input
                type="text"
                placeholder="Search by reference, PNR, agency, origin, destination..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-4 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              {['ALL', 'TICKETED', 'PENDING_VERIFICATION', 'PAYMENT_CONFIRMED', 'DRAFT', 'CANCELLED', 'FAILED'].map((st) => (
                <button
                  key={st}
                  onClick={() => setStatusFilter(st)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${
                    statusFilter === st
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          <div className="w-full overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                <tr>
                  <th className="px-3 py-3">Booking Ref</th>
                  <th className="px-3 py-3">Account / Agency</th>
                  <th className="px-3 py-3">Route &amp; Carrier</th>
                  <th className="px-3 py-3">Travel Date</th>
                  <th className="px-3 py-3">Financials</th>
                  <th className="px-3 py-3">Status</th>
                  <th className="px-3 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {isLoading ? (
                  <tr>
                    <td colSpan={7} className="px-3 py-8 text-center text-slate-400 text-xs">
                      Loading bookings...
                    </td>
                  </tr>
                ) : filteredBookings.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-3 py-8 text-center text-slate-400 text-xs">
                      No bookings matching your criteria.
                    </td>
                  </tr>
                ) : (
                  filteredBookings.map((b) => {
                    const providerCost =
                      (b.priceBreakdown?.providerBaseFare || 0) + (b.priceBreakdown?.taxes || 0);
                    const markup = (b.totalSellingPrice || 0) - providerCost;
                    const segment = b.segments?.[0];

                    return (
                      <tr key={b.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="px-3 py-3 align-top whitespace-nowrap">
                          <span className="font-mono font-bold text-slate-900 block text-xs">
                            {b.bookingReference}
                          </span>
                          {b.tboPnr ? (
                            <span className="text-[11px] font-mono font-semibold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200 inline-block mt-0.5">
                              PNR: {b.tboPnr}
                            </span>
                          ) : (
                            <span className="text-[11px] text-slate-400">PNR Pending</span>
                          )}
                        </td>

                        <td className="px-3 py-3 text-xs align-top">
                          {b.businessAccount ? (
                            <div>
                              <span className="font-semibold text-slate-900 block">
                                {b.businessAccount.name}
                              </span>
                              <span className="text-slate-400 font-mono text-[11px]">
                                {b.businessAccount.code || b.businessAccount.type}
                              </span>
                            </div>
                          ) : (
                            <span className="text-slate-600 font-medium">Individual</span>
                          )}
                        </td>

                        <td className="px-3 py-3 text-xs font-medium text-slate-700 align-top">
                          <div className="flex items-center gap-2">
                            <AirlineLogo
                              airlineCode={segment?.airlineCode}
                              airlineName={segment?.airlineName}
                              size="sm"
                            />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1 font-bold">
                                <span>{b.origin}</span>
                                <span>→</span>
                                <span>{b.destination}</span>
                              </div>
                              {segment && (
                                <span className="text-slate-500 text-[11px] block mt-0.5 truncate max-w-[140px]">
                                  {segment.airlineName || segment.airlineCode} {segment.flightNumber}
                                </span>
                              )}
                            </div>
                          </div>
                        </td>

                        <td className="px-3 py-3 text-xs text-slate-600 align-top whitespace-nowrap">
                          {formatDate(b.departureDate || b.createdAt)}
                        </td>

                        <td className="px-3 py-3 align-top whitespace-nowrap">
                          <div className="text-xs">
                            <span className="font-bold text-slate-900 block">
                              {formatCurrency(b.totalSellingPrice, b.currency || 'INR')}
                            </span>
                            <span className="text-[11px] text-emerald-600 font-medium block">
                              Markup: +{formatCurrency(markup > 0 ? markup : 0, b.currency || 'INR')}
                            </span>
                          </div>
                        </td>

                        <td className="px-3 py-3 align-top">
                          <Badge
                            variant={
                              b.status === 'CONFIRMED' || b.status === 'TICKETED'
                                ? 'success'
                                : b.status === 'CANCELLED' || b.status === 'FAILED'
                                ? 'danger'
                                : 'warning'
                            }
                          >
                            {b.status}
                          </Badge>
                        </td>

                        <td className="px-3 py-3 text-right align-top">
                          <div className="flex items-center justify-end gap-1.5">
                            <DownloadEticketButton
                              booking={b}
                              showPendingBadge={false}
                              iconOnly
                            />
                            <Button
                              size="sm"
                              variant="outline"
                              className="text-xs h-7 px-2.5"
                              onClick={() => setSelectedBooking(b)}
                            >
                              Details
                            </Button>
                            <button
                              type="button"
                              disabled={actionLoading === b.id}
                              aria-label={`More actions for ${b.bookingReference}`}
                              onClick={(e) => handleToggleRowMenu(e, b)}
                              className="inline-flex items-center justify-center w-7 h-7 rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors disabled:opacity-50"
                            >
                              {actionLoading === b.id ? (
                                <RefreshCw className="w-3.5 h-3.5 animate-spin text-brand-700" />
                              ) : (
                                <MoreVertical className="w-4 h-4" />
                              )}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Floating 3-Dot Row Actions Menu */}
      {openMenu && (
        <div
          style={{ top: openMenu.top, left: openMenu.left }}
          onClick={(e) => e.stopPropagation()}
          className="fixed z-50 w-52 rounded-xl bg-white border border-slate-200 shadow-xl py-1.5 text-xs"
        >
          <div className="px-3 py-1.5 border-b border-slate-100 text-[10px] font-mono font-bold text-slate-400 uppercase tracking-wider truncate">
            {openMenu.booking.bookingReference}
          </div>

          <Link
            href={`/bookings/${encodeURIComponent(openMenu.booking.bookingReference)}`}
            onClick={() => setOpenMenu(null)}
            className="w-full px-3 py-2 flex items-center gap-2 text-slate-700 hover:bg-slate-50 font-medium transition-colors"
          >
            <CalendarClock className="w-3.5 h-3.5 text-brand-700 shrink-0" />
            <span>Manage / Reschedule</span>
          </Link>

          {openMenu.booking.status !== 'CANCELLED' && (
            <button
              type="button"
              disabled={actionLoading === openMenu.booking.id}
              onClick={() => {
                const targetId = openMenu.booking.id;
                const targetRef = openMenu.booking.bookingReference;
                setOpenMenu(null);
                handleReconcile(targetId, targetRef);
              }}
              className="w-full px-3 py-2 flex items-center gap-2 text-slate-700 hover:bg-slate-50 font-medium transition-colors text-left disabled:opacity-50"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
              <span>Reconcile with TBO</span>
            </button>
          )}

          {openMenu.booking.status !== 'CANCELLED' && (
            openMenu.booking.status === 'DRAFT' ? (
              <button
                type="button"
                disabled={actionLoading === openMenu.booking.id}
                onClick={() => {
                  const target = openMenu.booking;
                  setOpenMenu(null);
                  setCancelTarget({ id: target.id, ref: target.bookingReference });
                }}
                className="w-full px-3 py-2 flex items-center gap-2 text-rose-700 hover:bg-rose-50 font-semibold transition-colors text-left border-t border-slate-100 mt-1 pt-2 disabled:opacity-50"
              >
                <XCircle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                <span>Cancel Draft Booking</span>
              </button>
            ) : (
              <Link
                href={`/bookings/${encodeURIComponent(openMenu.booking.bookingReference)}?tab=cancel`}
                onClick={() => setOpenMenu(null)}
                className="w-full px-3 py-2 flex items-center gap-2 text-rose-700 hover:bg-rose-50 font-semibold transition-colors border-t border-slate-100 mt-1 pt-2"
              >
                <XCircle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                <span>Cancel Booking</span>
              </Link>
            )
          )}
        </div>
      )}

      {/* Booking Details Modal */}
      {selectedBooking && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-2xl overflow-hidden border border-slate-200">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50">
              <div className="flex items-center space-x-2">
                <Ticket className="w-5 h-5 text-brand-600" />
                <h3 className="font-bold text-slate-900">
                  Booking Details: {selectedBooking.bookingReference}
                </h3>
              </div>
              <button
                onClick={() => setSelectedBooking(null)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-6 max-h-[80vh] overflow-y-auto text-xs">
              {/* Status and PNR banner */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 p-4 bg-slate-50 rounded-xl border border-slate-200">
                <div>
                  <span className="text-slate-500 font-medium block">Airline PNR</span>
                  <span className="text-base font-bold font-mono text-slate-900">
                    {selectedBooking.tboPnr || 'PENDING ISSUANCE'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 font-medium block mb-1">Status</span>
                  <Badge
                    variant={
                      selectedBooking.status === 'CONFIRMED' || selectedBooking.status === 'TICKETED'
                        ? 'success'
                        : selectedBooking.status === 'CANCELLED' || selectedBooking.status === 'FAILED'
                          ? 'destructive'
                          : 'warning'
                    }
                  >
                    {selectedBooking.status}
                  </Badge>
                </div>
                <div>
                  <span className="text-slate-500 font-medium block mb-1">Carrier</span>
                  <div className="flex items-center gap-2">
                    <AirlineLogo
                      airlineCode={selectedBooking.segments?.[0]?.airlineCode}
                      airlineName={selectedBooking.segments?.[0]?.airlineName}
                      size="xs"
                    />
                    <span className="text-sm font-bold text-slate-900">
                      {selectedBooking.segments?.[0]?.airlineName || selectedBooking.segments?.[0]?.airlineCode || 'N/A'}
                    </span>
                  </div>
                </div>
              </div>

              {Array.isArray(selectedBooking.segments) && selectedBooking.segments.length > 1 && (
                <FlightSegmentsBreakdown segments={selectedBooking.segments} compact />
              )}

              {/* Passengers */}
              <div>
                <h4 className="font-bold text-slate-900 text-sm mb-2 flex items-center">
                  <User className="w-4 h-4 mr-1 text-slate-600" />
                  Passengers ({selectedBooking.passengers?.length || 0})
                </h4>
                <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
                  {selectedBooking.passengers?.map((p: any, idx: number) => (
                    <div key={p.id || idx} className="p-3 flex justify-between items-center">
                      <span className="font-semibold text-slate-800">
                        {p.title} {p.firstName} {p.lastName}
                      </span>
                      <span className="text-slate-500">{p.gender} | Born: {p.dateOfBirth}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Financial Breakdown */}
              <div>
                <h4 className="font-bold text-slate-900 text-sm mb-2">Accounting & Fare Breakdown</h4>
                <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                  <div className="flex justify-between">
                    <span className="text-slate-500">Provider Base Fare:</span>
                    <span className="font-mono text-slate-700">
                      {formatCurrency(selectedBooking.priceBreakdown?.providerBaseFare || 0, 'INR')}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Aviation Taxes & Fees:</span>
                    <span className="font-mono text-slate-700">
                      {formatCurrency(selectedBooking.priceBreakdown?.taxes || 0, 'INR')}
                    </span>
                  </div>
                  <div className="flex justify-between font-bold border-t border-slate-200 pt-1.5">
                    <span className="text-slate-700">Total Provider Fare (Supplier Debit):</span>
                    <span className="font-mono text-slate-900">
                      {formatCurrency(
                        (selectedBooking.priceBreakdown?.providerBaseFare || 0) +
                          (selectedBooking.priceBreakdown?.taxes || 0),
                        'INR',
                      )}
                    </span>
                  </div>
                  <div className="flex justify-between font-bold text-emerald-700">
                    <span>One World Configured Markup:</span>
                    <span className="font-mono">
                      +
                      {formatCurrency(
                        (selectedBooking.totalSellingPrice || 0) -
                          ((selectedBooking.priceBreakdown?.providerBaseFare || 0) +
                            (selectedBooking.priceBreakdown?.taxes || 0)),
                        'INR',
                      )}
                    </span>
                  </div>
                  <div className="flex justify-between font-extrabold text-sm border-t border-slate-200 pt-2 text-slate-900">
                    <span>Final Selling Price (Wallet / Gateway):</span>
                    <span className="font-mono text-brand-700">
                      {formatCurrency(selectedBooking.totalSellingPrice, 'INR')}
                    </span>
                  </div>
                </div>
              </div>

              {/* Footer Actions */}
              <div className="pt-2 flex flex-wrap items-center justify-end gap-3">
                <Button variant="outline" onClick={() => setSelectedBooking(null)}>
                  Close
                </Button>
                <DownloadEticketButton booking={selectedBooking} variant="primary" size="md" />
              </div>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        title={`Cancel Draft Booking ${cancelTarget?.ref || ''}?`}
        description="Any pending wallet reservation associated with this draft will be released back to the account immediately."
        confirmLabel="Cancel Draft Booking"
        variant="destructive"
        isLoading={Boolean(cancelTarget && actionLoading === cancelTarget.id)}
        onConfirm={handleConfirmCancelDraft}
        onCancel={() => setCancelTarget(null)}
      />
    </div>
  );
}
