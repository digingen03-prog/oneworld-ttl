'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Plane,
  RefreshCw,
  Search,
  Ticket,
  Calendar,
  User,
  ArrowRight,
  X,
  FileText,
  Briefcase,
} from 'lucide-react';
import { formatCurrency, formatDate, safeArray } from '@/lib/utils';
import { apiClient } from '@/lib/api-client';
import { DownloadEticketButton } from '@/components/bookings/download-eticket-button';
import { AirlineLogo } from '@/components/flights/airline-logo';
import { FlightSegmentsBreakdown } from '@/components/flights/flight-segments-breakdown';

export default function CorporateBookingsPage() {
  const [bookings, setBookings] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedBooking, setSelectedBooking] = useState<any>(null);

  const fetchBookings = async () => {
    setIsLoading(true);
    try {
      const data: any = await apiClient.get('/bookings');
      setBookings(safeArray(data));
    } catch (err: any) {
      console.error('Failed to load corporate trips', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchBookings();
  }, []);

  const filteredBookings = bookings.filter((b) => {
    const q = searchQuery.toLowerCase();
    return (
      !searchQuery ||
      b.bookingReference?.toLowerCase().includes(q) ||
      b.tboPnr?.toLowerCase().includes(q) ||
      b.origin?.toLowerCase().includes(q) ||
      b.destination?.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Corporate Employee Bookings</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            View employee itineraries, airline PNRs, baggage rules, and corporate travel invoices.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Button variant="outline" size="sm" onClick={fetchBookings} disabled={isLoading}>
            <RefreshCw className={`w-4 h-4 shrink-0 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </Button>
          <Link href="/corporate/flights">
            <Button size="sm" className="bg-purple-700 hover:bg-purple-800 text-white">
              <Plane className="w-4 h-4 shrink-0" />
              <span>Book Corporate Flight</span>
            </Button>
          </Link>
        </div>
      </div>

      {/* Search and Table */}
      <Card className="shadow-sm">
        <CardHeader className="border-b border-slate-100 pb-4">
          <div className="relative max-w-md">
            <Search className="w-4 h-4 absolute left-3 top-3 text-slate-400" />
            <input
              type="text"
              placeholder="Search by reference, PNR, origin, destination..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-4 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500"
            />
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <div className="w-full overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                <tr>
                  <th className="px-3.5 py-3">Reference</th>
                  <th className="px-3.5 py-3">PNR</th>
                  <th className="px-3.5 py-3">Route &amp; Carrier</th>
                  <th className="px-3.5 py-3">Travel Date</th>
                  <th className="px-3.5 py-3">Amount</th>
                  <th className="px-3.5 py-3">Status</th>
                  <th className="px-3.5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {isLoading ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-400 text-xs">
                      Loading corporate bookings...
                    </td>
                  </tr>
                ) : filteredBookings.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-12 text-center text-slate-400 text-xs">
                      <div className="w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center mx-auto text-slate-400 mb-2">
                        <Briefcase className="w-5 h-5" />
                      </div>
                      No corporate flight bookings recorded yet.
                    </td>
                  </tr>
                ) : (
                  filteredBookings.map((b) => (
                    <tr key={b.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="px-3.5 py-3 font-mono font-bold text-xs text-slate-900 break-all">
                        {b.bookingReference}
                      </td>
                      <td className="px-3.5 py-3 text-xs font-mono font-bold text-emerald-700 whitespace-nowrap">
                        {b.tboPnr || '—'}
                      </td>
                      <td className="px-3.5 py-3 text-xs font-medium text-slate-800">
                        <div className="flex items-center gap-2">
                          <AirlineLogo
                            airlineCode={b.segments?.[0]?.airlineCode}
                            airlineName={b.segments?.[0]?.airlineName}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <div className="font-bold">{b.origin} → {b.destination}</div>
                            <div className="text-[11px] text-slate-500 truncate max-w-[140px]">
                              {b.segments?.[0]?.airlineName || b.segments?.[0]?.airlineCode || 'Commercial Carrier'}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-3.5 py-3 text-xs text-slate-600 whitespace-nowrap">
                        {formatDate(b.departureDate || b.createdAt)}
                      </td>
                      <td className="px-3.5 py-3 text-xs font-bold text-slate-900 whitespace-nowrap">
                        {formatCurrency(b.totalSellingPrice, b.currency || 'INR')}
                      </td>
                      <td className="px-3.5 py-3">
                        <Badge
                          variant={
                            b.status === 'CONFIRMED' || b.status === 'TICKETED'
                              ? 'success'
                              : b.status === 'CANCELLED' || b.status === 'FAILED'
                              ? 'destructive'
                              : 'warning'
                          }
                        >
                          {b.status}
                        </Badge>
                      </td>
                      <td className="px-3.5 py-3 text-right">
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          <DownloadEticketButton
                            booking={b}
                            showPendingBadge={false}
                            className="text-xs h-7 px-2.5"
                          />
                          <Link href={`/bookings/${encodeURIComponent(b.bookingReference)}`}>
                            <Button size="sm" variant="default" className="text-xs h-7 px-2.5">
                              Manage
                            </Button>
                          </Link>
                          <Button
                            size="sm"
                            variant="outline"
                            className="text-xs h-7 px-2.5"
                            onClick={() => setSelectedBooking(b)}
                          >
                            {b.status === 'TICKETED' || b.status === 'CONFIRMED' ? 'View E-Ticket' : 'Details'}
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Ticket Details Modal */}
      {selectedBooking && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-xl overflow-hidden border border-slate-200">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50">
              <div className="flex items-center space-x-2">
                <Ticket className="w-5 h-5 text-purple-600" />
                <h3 className="font-bold text-slate-900">
                  {selectedBooking.status === 'TICKETED' || selectedBooking.status === 'CONFIRMED'
                    ? 'Corporate E-Ticket'
                    : 'Booking Details'}
                  : {selectedBooking.bookingReference}
                </h3>
              </div>
              <button
                onClick={() => setSelectedBooking(null)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-5 text-xs max-h-[80vh] overflow-y-auto">
              <div
                className={`flex items-center justify-between p-4 rounded-xl border ${
                  selectedBooking.status === 'TICKETED'
                    ? 'bg-purple-50/70 border-purple-200'
                    : 'bg-amber-50/70 border-amber-200'
                }`}
              >
                <div>
                  <span
                    className={`text-[11px] font-semibold block ${
                      selectedBooking.status === 'TICKETED' ? 'text-purple-700' : 'text-amber-700'
                    }`}
                  >
                    AIRLINE PNR
                  </span>
                  <span
                    className={`text-lg font-bold font-mono ${
                      selectedBooking.status === 'TICKETED' ? 'text-purple-900' : 'text-amber-900'
                    }`}
                  >
                    {selectedBooking.tboPnr || 'ISSUANCE PENDING'}
                  </span>
                </div>
                <div className="text-right">
                  <span
                    className={`text-[11px] font-semibold block ${
                      selectedBooking.status === 'TICKETED' ? 'text-purple-700' : 'text-amber-700'
                    }`}
                  >
                    STATUS
                  </span>
                  <Badge
                    variant={
                      selectedBooking.status === 'TICKETED' || selectedBooking.status === 'CONFIRMED'
                        ? 'success'
                        : selectedBooking.status === 'CANCELLED' || selectedBooking.status === 'FAILED'
                          ? 'destructive'
                          : 'warning'
                    }
                  >
                    {selectedBooking.status}
                  </Badge>
                </div>
              </div>

              {/* Flight info */}
              <div>
                <h4 className="font-bold text-slate-800 text-sm mb-2">Flight Information</h4>
                <div className="p-3 bg-slate-50 rounded-lg space-y-1.5 border border-slate-200">
                  <div className="flex justify-between">
                    <span className="text-slate-500">Route:</span>
                    <span className="font-bold text-slate-900">{selectedBooking.origin} → {selectedBooking.destination}</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-slate-500">Flight:</span>
                    <span className="font-semibold text-slate-800 flex items-center gap-2">
                      <AirlineLogo
                        airlineCode={selectedBooking.segments?.[0]?.airlineCode}
                        airlineName={selectedBooking.segments?.[0]?.airlineName}
                        size="xs"
                      />
                      <span>
                        {selectedBooking.segments?.[0]?.airlineName || selectedBooking.segments?.[0]?.airlineCode || 'Carrier'} ({selectedBooking.segments?.[0]?.flightNumber})
                      </span>
                    </span>
                  </div>
                  {Array.isArray(selectedBooking.segments) && selectedBooking.segments.length > 1 && (
                    <FlightSegmentsBreakdown segments={selectedBooking.segments} compact className="mt-2 bg-white" />
                  )}
                  <div className="flex justify-between">
                    <span className="text-slate-500">Date:</span>
                    <span className="text-slate-800">{formatDate(selectedBooking.departureDate)}</span>
                  </div>
                </div>
              </div>

              {/* Passengers */}
              <div>
                <h4 className="font-bold text-slate-800 text-sm mb-2">Passenger Manifest</h4>
                <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
                  {selectedBooking.passengers?.map((p: any, i: number) => {
                    const ticket = selectedBooking.tickets?.find((t: any) => t.passengerId === p.id);
                    return (
                      <div key={p.id || i} className="p-3 flex justify-between items-center">
                        <div>
                          <span className="font-bold text-slate-900 block">{p.title} {p.firstName} {p.lastName}</span>
                          <span className="text-[11px] text-slate-500">Type: {p.type || 'Adult'}</span>
                        </div>
                        {ticket?.ticketNumber && (
                          <div className="text-right">
                            <span className="text-[10px] text-slate-400 block uppercase font-semibold">Ticket No</span>
                            <span className="font-mono font-bold text-slate-800">{ticket.ticketNumber}</span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Total Paid */}
              <div className="p-4 bg-slate-900 text-white rounded-xl flex justify-between items-center">
                <span className="font-semibold">Corporate Settled Fare:</span>
                <span className="text-base font-extrabold text-emerald-400">
                  {formatCurrency(selectedBooking.totalSellingPrice, selectedBooking.currency || 'INR')}
                </span>
              </div>

              <div className="pt-2 flex flex-wrap items-center justify-end gap-3">
                <Button variant="outline" onClick={() => setSelectedBooking(null)}>
                  Close
                </Button>
                <Button variant="outline" onClick={() => window.print()}>
                  <FileText className="w-4 h-4 mr-1.5" />
                  Print Corporate Itinerary
                </Button>
                <DownloadEticketButton booking={selectedBooking} variant="primary" size="md" />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
