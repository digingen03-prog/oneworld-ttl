'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Plane, Ticket, Wallet, Building, ArrowRight, ShieldCheck, Briefcase } from 'lucide-react';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  formatCurrency,
  formatDate,
  safeArray,
  unwrapData,
  extractBusinessAccount,
  extractWalletBalances,
} from '@/lib/utils';
import { apiClient } from '@/lib/api-client';
import { AirlineLogo } from '@/components/flights/airline-logo';

export default function CorporateDashboardPage() {
  const [profile, setProfile] = useState<any>(null);
  const [wallet, setWallet] = useState<any>(null);
  const [bookings, setBookings] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const fetchData = async () => {
    setIsLoading(true);
    try {
      const [meRes, walletRes, bookingsRes]: [any, any, any] = await Promise.all([
        apiClient.get('/auth/me'),
        apiClient.get('/business-wallet').catch(() => null),
        apiClient.get('/bookings').catch(() => []),
      ]);
      setProfile(unwrapData(meRes, null));
      if (walletRes) setWallet(unwrapData(walletRes, null));
      setBookings(safeArray(bookingsRes));
    } catch (err) {
      console.error('Failed to load corporate dashboard data', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const bAccount = extractBusinessAccount(profile, wallet);
  const { availableBalance: availableBal, reservedBalance: reservedBal } = extractWalletBalances(
    wallet,
    bAccount,
  );
  const confirmedTrips = bookings.filter((b) => b.status === 'CONFIRMED' || b.status === 'TICKETED');

  return (
    <div className="space-y-8">
      {/* Top Banner */}
      <div className="bg-gradient-to-r from-slate-900 via-purple-950 to-purple-900 rounded-2xl p-6 sm:p-8 text-white flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6 shadow-sm">
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <Badge className="bg-purple-500/30 text-purple-200 border border-purple-400/40 text-[11px] font-bold">
              CORPORATE TRAVEL PARTNER
            </Badge>
          </div>
          <h1 className="text-2xl font-bold tracking-tight">
            {bAccount?.name || (isLoading ? 'Loading corporate workspace...' : 'Corporate Travel Partner')}
          </h1>
          <p className="text-xs text-slate-300 max-w-xl">
            {bAccount?.code ? (
              <>
                Corporate Code: <span className="font-mono text-emerald-400 font-bold">{bAccount.code}</span> •{' '}
              </>
            ) : null}
            Centralized corporate travel desk with automated travel expense ledger and monthly billing statements.
          </p>
        </div>
        <Link href="/corporate/flights">
          <Button variant="secondary" size="md" className="shrink-0 bg-white text-slate-900 hover:bg-slate-100 font-bold shadow-md">
            <Plane className="w-4 h-4 mr-2" />
            Book Business Travel
          </Button>
        </Link>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
        <Card className="p-6 border-l-4 border-l-emerald-600 bg-white shadow-sm">
          <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
            Available Travel Budget
          </span>
          <div className="text-3xl font-extrabold text-emerald-700 mt-2">
            {formatCurrency(availableBal, 'INR')}
          </div>
          <p className="text-xs text-slate-400 mt-2">Allocated corporate credit line</p>
        </Card>

        <Card className="p-6 border-l-4 border-l-amber-500 bg-white shadow-sm">
          <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
            Pending Ticket Settlement
          </span>
          <div className="text-3xl font-extrabold text-amber-600 mt-2">
            {formatCurrency(reservedBal, 'INR')}
          </div>
          <p className="text-xs text-slate-400 mt-2">Held for in-flight ticketing approval</p>
        </Card>

        <Card className="p-6 bg-white shadow-sm">
          <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
            Employee Trips
          </span>
          <div className="text-3xl font-extrabold text-slate-900 mt-2">
            {confirmedTrips.length}
          </div>
          <p className="text-xs text-slate-400 mt-2">{bookings.length} lifetime reservations</p>
        </Card>
      </div>

      {/* Recent Corporate Bookings */}
      <Card className="shadow-sm">
        <CardHeader className="border-b border-slate-100 pb-4">
          <div className="flex items-center justify-between">
            <CardTitle className="text-base font-bold text-slate-900 flex items-center">
              <Plane className="w-4 h-4 mr-2 text-purple-700" />
              Corporate Travel Bookings
            </CardTitle>
            <Link href="/corporate/bookings" className="text-xs font-semibold text-purple-700 hover:underline flex items-center">
              View all trips <ArrowRight className="w-3.5 h-3.5 ml-1" />
            </Link>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="p-8 text-center text-xs text-slate-400">Loading corporate travel records...</div>
          ) : bookings.length === 0 ? (
            <div className="py-12 text-center space-y-3">
              <div className="w-12 h-12 rounded-full bg-slate-50 border border-slate-200 flex items-center justify-center mx-auto text-slate-400">
                <Ticket className="w-6 h-6" />
              </div>
              <h4 className="text-sm font-bold text-slate-800">No Corporate Bookings Recorded</h4>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                No employee trips have been booked under this corporate account yet.
              </p>
              <Link href="/corporate/flights" className="inline-block pt-2">
                <Button size="sm">
                  <Plane className="w-4 h-4 shrink-0" />
                  <span>Search &amp; Book Flight</span>
                </Button>
              </Link>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  <tr>
                    <th className="px-6 py-3">Reference</th>
                    <th className="px-6 py-3">Airline PNR</th>
                    <th className="px-6 py-3">Route & Airline</th>
                    <th className="px-6 py-3">Date</th>
                    <th className="px-6 py-3">Settlement Amount</th>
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
                              {b.segments?.[0]?.airlineName || b.segments?.[0]?.airlineCode || 'Commercial Flight'}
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
                              ? 'destructive'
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
