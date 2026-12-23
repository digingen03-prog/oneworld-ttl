'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { BarChart3, FileDown, RefreshCw, Ticket, Plane, Wallet, Users } from 'lucide-react';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { apiClient } from '@/lib/api-client';
import { formatCurrency, formatDate, unwrapData } from '@/lib/utils';

export function PortalReportsView({
  endpoint,
  title,
  subtitle,
  travellerLabel = 'Customer',
  csvPrefix = 'portal-report',
}: {
  endpoint: '/reports/agency' | '/reports/corporate';
  title: string;
  subtitle: string;
  travellerLabel?: string;
  csvPrefix?: string;
}) {
  const [report, setReport] = useState<any>(null);
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchReport = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (fromDate) qs.set('from', fromDate);
      if (toDate) qs.set('to', toDate);
      const url = qs.toString() ? `${endpoint}?${qs.toString()}` : endpoint;
      const res: any = await apiClient.get(url);
      setReport(unwrapData<any>(res, null));
    } catch (err: any) {
      setError(err?.message || 'Unable to load reports.');
    } finally {
      setLoading(false);
    }
  }, [endpoint, fromDate, toDate]);

  useEffect(() => {
    fetchReport();
  }, [fetchReport]);

  const handleExportCsv = () => {
    if (!report?.recentBookings) return;
    const rows = [
      ['Booking Reference', 'Date', 'Route', 'Airline', travellerLabel, 'Status', 'Payment Status', 'Amount', 'Currency'],
      ...report.recentBookings.map((b: any) => [
        b.bookingReference,
        b.createdAt,
        b.route,
        b.airlineCode || '',
        b.leadPassenger || '',
        b.status,
        b.paymentStatus,
        b.sellingPrice,
        b.currency || report.currency || 'INR',
      ]),
    ];
    const csv = rows
      .map((r) => r.map((cell: any) => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${csvPrefix}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const currency = report?.currency || 'INR';
  const summary = report?.summary || {};

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <BarChart3 className="w-6 h-6 text-brand-700" />
            <span>{title}</span>
          </h1>
          <p className="text-sm text-slate-500 mt-1">{subtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
            aria-label="From date"
          />
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
            aria-label="To date"
          />
          <Button variant="outline" size="sm" onClick={fetchReport} disabled={loading}>
            <RefreshCw className={`w-4 h-4 mr-1.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
          <Button size="sm" onClick={handleExportCsv} disabled={!report?.recentBookings?.length}>
            <FileDown className="w-4 h-4 mr-1.5" />
            Export CSV
          </Button>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">
          {error}
        </div>
      )}

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardContent className="pt-5">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500 uppercase">
              <span>Total Bookings</span>
              <Ticket className="w-4 h-4 text-brand-600" />
            </div>
            <div className="text-2xl font-extrabold text-slate-900 mt-2">
              {summary.totalBookings ?? 0}
            </div>
            <div className="text-xs text-slate-500 mt-1">
              {summary.ticketedBookings ?? 0} ticketed · {summary.cancelledBookings ?? 0} cancelled
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500 uppercase">
              <span>Booking Value</span>
              <Plane className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="text-2xl font-extrabold text-slate-900 mt-2">
              {formatCurrency(summary.totalBookingValue ?? 0, currency)}
            </div>
            <div className="text-xs text-slate-500 mt-1">Active & ticketed bookings</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500 uppercase">
              <span>Available Wallet</span>
              <Wallet className="w-4 h-4 text-brand-700" />
            </div>
            <div className="text-2xl font-extrabold text-slate-900 mt-2">
              {formatCurrency(summary.availableWalletBalance ?? 0, currency)}
            </div>
            <div className="text-xs text-slate-500 mt-1">
              Reserved: {formatCurrency(summary.reservedWalletBalance ?? 0, currency)}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500 uppercase">
              <span>Pending Bookings</span>
              <Users className="w-4 h-4 text-amber-600" />
            </div>
            <div className="text-2xl font-extrabold text-slate-900 mt-2">
              {summary.pendingBookings ?? 0}
            </div>
            <div className="text-xs text-slate-500 mt-1">In progress or verification</div>
          </CardContent>
        </Card>
      </div>

      {/* Breakdowns */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Airline-wise Summary</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            {(report?.byAirline || []).length === 0 ? (
              <p className="text-slate-500 text-xs">No airline data in selected range.</p>
            ) : (
              report.byAirline.slice(0, 8).map((row: any) => (
                <div key={row.airline} className="flex items-center justify-between py-1 border-b border-slate-100 last:border-0">
                  <span className="font-semibold text-slate-800">{row.airline}</span>
                  <span className="text-xs text-slate-600">
                    {row.bookings} · <strong className="text-slate-900">{formatCurrency(row.value, currency)}</strong>
                  </span>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Route-wise Summary</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            {(report?.byRoute || []).length === 0 ? (
              <p className="text-slate-500 text-xs">No route data in selected range.</p>
            ) : (
              report.byRoute.slice(0, 8).map((row: any) => (
                <div key={row.route} className="flex items-center justify-between py-1 border-b border-slate-100 last:border-0">
                  <span className="font-semibold text-slate-800">{row.route}</span>
                  <span className="text-xs text-slate-600">
                    {row.bookings} · <strong className="text-slate-900">{formatCurrency(row.value, currency)}</strong>
                  </span>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-sm">{travellerLabel}-wise Summary</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            {(report?.byTraveller || []).length === 0 ? (
              <p className="text-slate-500 text-xs">No traveller data in selected range.</p>
            ) : (
              report.byTraveller.slice(0, 8).map((row: any) => (
                <div key={row.traveller} className="flex items-center justify-between py-1 border-b border-slate-100 last:border-0">
                  <span className="font-medium text-slate-800 truncate pr-2">{row.traveller}</span>
                  <span className="text-xs text-slate-600 shrink-0">
                    {row.bookings} · <strong className="text-slate-900">{formatCurrency(row.value, currency)}</strong>
                  </span>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {/* Recent Bookings Table */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Recent Booking Ledger</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                  <th className="py-2.5 pr-3">Reference</th>
                  <th className="py-2.5 px-3">Date</th>
                  <th className="py-2.5 px-3">Route</th>
                  <th className="py-2.5 px-3">{travellerLabel}</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 pl-3 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(report?.recentBookings || []).length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-500">
                      {loading ? 'Loading report...' : 'No bookings found for the selected period.'}
                    </td>
                  </tr>
                ) : (
                  report.recentBookings.map((b: any) => (
                    <tr key={b.bookingReference} className="hover:bg-slate-50/70">
                      <td className="py-2.5 pr-3 font-mono font-semibold text-slate-900">
                        {b.bookingReference}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600">{formatDate(b.createdAt)}</td>
                      <td className="py-2.5 px-3 font-medium text-slate-800">{b.route}</td>
                      <td className="py-2.5 px-3 text-slate-600">{b.leadPassenger}</td>
                      <td className="py-2.5 px-3">
                        <Badge variant="outline" className="text-[11px]">
                          {b.status}
                        </Badge>
                      </td>
                      <td className="py-2.5 pl-3 text-right font-semibold text-slate-900">
                        {formatCurrency(b.sellingPrice, b.currency || currency)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
