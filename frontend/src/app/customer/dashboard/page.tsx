'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Plane, Calendar, ShieldCheck, Ticket, Wallet, Building2, ArrowRight, RefreshCw } from 'lucide-react';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { formatCurrency, formatDate, safeArray, unwrapData, extractBusinessAccount } from '@/lib/utils';
import { apiClient } from '@/lib/api-client';
import { AirlineLogo } from '@/components/flights/airline-logo';

export default function CustomerDashboardPage() {
  const [profile, setProfile] = useState<any>(null);
  const [wallet, setWallet] = useState<any>(null);
  const [bookings, setBookings] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const fetchData = async () => {
    setIsLoading(true);
    setLoadError(null);
    const token = typeof window !== 'undefined' ? localStorage.getItem('oneworld_access_token') : null;
    if (!token) {
      if (typeof window !== 'undefined') window.location.href = '/login';
      return;
    }

    try {
      const rawMe: any = await apiClient.get('/auth/me');
      const meRes = unwrapData<any>(rawMe, null);
      setProfile(meRes);

      if (meRes?.role === 'SUPER_ADMIN') {
        window.location.href = '/admin/dashboard';
        return;
      }

      const accType = extractBusinessAccount(meRes)?.type || meRes?.businessAccountType;
      if (accType === 'TRAVEL_AGENCY') {
        window.location.href = '/agency/dashboard';
        return;
      } else if (accType === 'CORPORATE') {
        window.location.href = '/corporate/dashboard';
        return;
      }

      const bookingsRes = await apiClient.get('/bookings').catch(() => []);
      setBookings(safeArray(bookingsRes));
    } catch (err: any) {
      console.error('Failed to load customer dashboard data', err);
      setLoadError(err.message || 'Unable to connect to the server. Please verify the service is running.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const bAccount = extractBusinessAccount(profile);
  const isB2B = bAccount && bAccount.type !== 'INDIVIDUAL';
  const availableBal = Number(
    wallet?.wallet?.availableBalance ??
      wallet?.availableBalance ??
      wallet?.balance ??
      bAccount?.wallet?.availableBalance ??
      bAccount?.wallet?.balance ??
      0,
  );
  const reservedBal = Number(
    wallet?.wallet?.reservedBalance ??
      wallet?.reservedBalance ??
      bAccount?.wallet?.reservedBalance ??
      0,
  );

  const upcomingBookings = bookings.filter(
    (b) => b.status === 'CONFIRMED' || b.status === 'TICKETED',
  );

  return (
    <div className="space-y-8">
      {loadError && (
        <div className="p-4 bg-rose-50 border border-rose-200 rounded-xl flex flex-wrap items-center justify-between gap-3 text-rose-800 text-sm">
          <div className="flex items-center gap-2">
            <span className="font-semibold">Notice:</span>
            <span>{loadError}</span>
          </div>
          <Button size="sm" variant="outline" onClick={fetchData} className="border-rose-300 text-rose-700 hover:bg-rose-100">
            Retry Connection
          </Button>
        </div>
      )}

      {/* Top Banner */}
      <div className="bg-gradient-to-r from-slate-900 via-brand-950 to-brand-900 rounded-2xl p-6 sm:p-8 text-white flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6 shadow-sm">
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <Badge className="bg-white/20 text-white border-none text-[11px]">
              {bAccount ? bAccount.type.replace('_', ' ') : 'INDIVIDUAL TRAVELER'}
            </Badge>
          </div>
          <h1 className="text-2xl font-bold tracking-tight">
            Welcome, {bAccount?.name || profile?.customer?.firstName || 'Traveler'}
          </h1>
          <p className="text-xs text-slate-300 max-w-xl">
            {isB2B
              ? `Manage your allocated business wallet credit, search commercial flights, and issue instant tickets.`
              : `Search flights, view your booked itineraries, download confirmed e-tickets, and review travel records.`}
          </p>
        </div>
        <Link href="/">
          <Button variant="secondary" size="md" className="shrink-0">
            <Plane className="w-4 h-4 mr-2" />
            Search & Book Flights
          </Button>
        </Link>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
        {isB2B ? (
          <>
            <Card className="p-6 border-l-4 border-l-emerald-600 bg-white shadow-sm">
              <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                Available Wallet Balance
              </span>
              <div className="text-3xl font-extrabold text-emerald-700 mt-2">
                {formatCurrency(availableBal, 'INR')}
              </div>
              <p className="text-xs text-slate-400 mt-2">
                Available for instant flight ticketing
              </p>
            </Card>

            <Card className="p-6 bg-white shadow-sm">
              <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                Reserved in Pending Ticketing
              </span>
              <div className="text-3xl font-extrabold text-amber-600 mt-2">
                {formatCurrency(reservedBal, 'INR')}
              </div>
              <p className="text-xs text-slate-400 mt-2">Held during provider settlement</p>
            </Card>

            <Card className="p-6 bg-white shadow-sm">
              <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                Confirmed Trips
              </span>
              <div className="text-3xl font-extrabold text-slate-900 mt-2">
                {upcomingBookings.length}
              </div>
              <p className="text-xs text-slate-400 mt-2">Total ticketed reservations</p>
            </Card>
          </>
        ) : (
          <>
            <Card className="p-6 bg-white shadow-sm">
              <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                Upcoming Flights
              </span>
              <div className="text-3xl font-extrabold text-slate-900 mt-2">
                {upcomingBookings.length}
              </div>
              <p className="text-xs text-slate-400 mt-2">Active confirmed reservations</p>
            </Card>

            <Card className="p-6 bg-white shadow-sm">
              <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                Total Bookings
              </span>
              <div className="text-3xl font-extrabold text-slate-900 mt-2">{bookings.length}</div>
              <p className="text-xs text-slate-400 mt-2">Lifetime itineraries</p>
            </Card>

            <Card className="p-6 bg-white shadow-sm">
              <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                Payment Method
              </span>
              <div className="text-xl font-bold text-slate-900 mt-2">Instant Gateway</div>
              <p className="text-xs text-slate-400 mt-2">Net banking, UPI, Credit Card</p>
            </Card>
          </>
        )}
      </div>

      {/* Bookings Section */}
      <Card className="shadow-sm">
        <CardHeader className="border-b border-slate-100 pb-4">
          <div className="flex items-center justify-between">
            <CardTitle className="text-base font-bold text-slate-900 flex items-center">
              <Plane className="w-4 h-4 mr-2 text-brand-700" />
              Recent Bookings & Itineraries
            </CardTitle>
            <Link href="/customer/bookings" className="text-xs font-semibold text-brand-700 hover:underline flex items-center">
              View all trips <ArrowRight className="w-3.5 h-3.5 ml-1" />
            </Link>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="p-8 text-center text-xs text-slate-400">Loading your itineraries...</div>
          ) : bookings.length === 0 ? (
            <div className="py-12 text-center space-y-3">
              <div className="w-12 h-12 rounded-full bg-slate-50 border border-slate-200 flex items-center justify-center mx-auto text-slate-400">
                <Ticket className="w-6 h-6" />
              </div>
              <h4 className="text-sm font-bold text-slate-800">No Booking Records Found</h4>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                You have not booked any flights yet. Confirmed itineraries and ticket receipts will appear here.
              </p>
              <Link href="/" className="inline-block pt-2">
                <Button size="sm">
                  <Plane className="w-4 h-4 mr-2" />
                  Search & Book Flight
                </Button>
              </Link>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  <tr>
                    <th className="px-6 py-3">Reference</th>
                    <th className="px-6 py-3">PNR</th>
                    <th className="px-6 py-3">Route & Airline</th>
                    <th className="px-6 py-3">Date</th>
                    <th className="px-6 py-3">Amount</th>
                    <th className="px-6 py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {bookings.slice(0, 5).map((b) => (
                    <tr key={b.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="px-6 py-4 font-mono font-bold text-xs text-slate-900">
                        {b.bookingReference}
                      </td>
                      <td className="px-6 py-4 text-xs font-mono font-bold text-emerald-700">
                        {b.tboPnr || '—'}
                      </td>
                      <td className="px-6 py-4 text-xs font-medium text-slate-800">
                        <div className="flex items-center gap-2.5">
                          <AirlineLogo
                            airlineCode={b.segments?.[0]?.airlineCode}
                            airlineName={b.segments?.[0]?.airlineName}
                            size="sm"
                          />
                          <div>
                            <div className="font-bold">{b.origin} → {b.destination}</div>
                            <div className="text-[11px] text-slate-500">
                              {b.segments?.[0]?.airlineName || b.segments?.[0]?.airlineCode || 'Flight'}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-6 py-4 text-xs text-slate-600">
                        {formatDate(b.departureDate || b.createdAt)}
                      </td>
                      <td className="px-6 py-4 text-xs font-bold text-slate-900">
                        {formatCurrency(b.totalSellingPrice, b.currency || 'INR')}
                      </td>
                      <td className="px-6 py-4">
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
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
