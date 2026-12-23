'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { formatCurrency } from '@/lib/utils';
import { apiClient } from '@/lib/api-client';
import {
  Coins,
  Send,
  Plane,
  TrendingUp,
  Building2,
  Users,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  PlusCircle,
  Clock,
} from 'lucide-react';

export default function AdminDashboardPage() {
  const [stats, setStats] = useState<any>(null);
  const [queueStatus, setQueueStatus] = useState<any>(null);
  const [sweepNotice, setSweepNotice] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [sweepRunning, setSweepRunning] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchStats = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const [statsRes, queuesRes]: [any, any] = await Promise.all([
        apiClient.get('/admin/dashboard-stats'),
        apiClient.get('/admin/queues/status').catch(() => null),
      ]);
      setStats(statsRes?.data || statsRes);
      if (queuesRes) {
        setQueueStatus(queuesRes?.data || queuesRes);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load live dashboard metrics');
    } finally {
      setIsLoading(false);
    }
  };

  const handleRunSweep = async (kind: 'reconciliation' | 'expired-cleanup') => {
    if (sweepRunning !== null) return;
    setSweepRunning(kind);
    setSweepNotice(null);
    try {
      const res: any = await apiClient.post(`/admin/queues/trigger/${kind}`, {});
      const data = res?.data || res;
      if (kind === 'reconciliation') {
        setSweepNotice({
          type: 'success',
          text: `Pending Reconciliation sweep complete: scanned ${data.scanned ?? 0}, ticketed ${data.confirmedTicketed ?? 0}, failed ${data.confirmedFailed ?? 0}, still pending ${data.stillPending ?? 0}.`,
        });
      } else {
        setSweepNotice({
          type: 'success',
          text: `Expired Reservation Cleanup complete: scanned ${data.scanned ?? 0}, expired ${data.expiredAndCancelled ?? 0}, wallet reservations released ${data.reservationsReleased ?? 0}.`,
        });
      }
      await fetchStats();
      window.dispatchEvent(new Event('oneworld-wallet-updated'));
    } catch (err: any) {
      setSweepNotice({
        type: 'error',
        text: err?.message || 'Worker sweep failed.',
      });
    } finally {
      setSweepRunning(null);
    }
  };

  useEffect(() => {
    fetchStats();
  }, []);

  const providerVerified = stats?.providerWallet?.verifiedFunding ?? 0;
  const unallocatedPool = stats?.providerWallet?.unallocatedFunding ?? 0;
  const totalBusinessWallets = stats?.businessWallets?.totalBalances ?? 0;
  const grossMarkupRevenue = stats?.financialLedger?.totalGrossMarkupRevenue ?? 0;
  const totalBookings = stats?.bookings?.total ?? 0;
  const ticketedBookings = stats?.bookings?.ticketed ?? 0;
  const activeAgencies = stats?.accounts?.totalTravelAgencies ?? 0;
  const activeCorporates = stats?.accounts?.totalCorporateAccounts ?? 0;

  // Derived real server indicators (no hardcoded status messages)
  const flightEngine = stats?.flightEngine;
  const ledgerBalanced = stats?.financialLedger?.isBalanced;
  const netImbalance = Number(stats?.financialLedger?.netImbalance ?? 0);

  return (
    <div className="space-y-6">
      {/* Top Header & Live Operations Status */}
      <div className="flex flex-col gap-4">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              System Operations Dashboard
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              Centralized flight consolidator control, airline provider balance, and B2B wallet distribution.
            </p>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={fetchStats}
            isLoading={isLoading}
            className="self-start sm:self-auto"
          >
            {!isLoading && <RefreshCw className="w-3.5 h-3.5 shrink-0" />}
            <span>{isLoading ? 'Refreshing...' : 'Refresh Matrix'}</span>
          </Button>
        </div>

        {/* Live Status Indicators Strip */}
        <div className="flex flex-wrap items-center gap-2">
          {flightEngine ? (
            <Badge variant={flightEngine.online ? 'success' : 'destructive'}>
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  flightEngine.online ? 'bg-emerald-500' : 'bg-red-500'
                }`}
              />
              {flightEngine.label}
            </Badge>
          ) : (
            <Badge variant="secondary">
              {error ? 'Flight Engine Unreachable' : 'Checking Flight Engine...'}
            </Badge>
          )}

          {stats?.systemMode && (
            <Badge
              variant={
                stats.systemMode.tboEnvironment === 'PRODUCTION' &&
                stats.systemMode.liveTicketingEnabled
                  ? 'success'
                  : 'warning'
              }
            >
              {stats.systemMode.modeLabel}
            </Badge>
          )}

          {stats?.financialLedger !== undefined ? (
            <Badge variant={ledgerBalanced ? 'outline' : 'destructive'}>
              {ledgerBalanced
                ? 'Ledger Balanced (₹0.00 Imbalance)'
                : `Ledger Imbalance: ${formatCurrency(netImbalance, 'INR')}`}
            </Badge>
          ) : (
            <Badge variant="outline">
              {error ? 'Ledger Status Unavailable' : 'Verifying Ledger...'}
            </Badge>
          )}
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
          <span>Unable to reach live metrics API: {error}.</span>
        </div>
      )}

      {/* 4 Primary Financial Matrix Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 lg:gap-5">
        <Card className="border-l-4 border-l-brand-700 shadow-sm flex flex-col justify-between h-full">
          <CardHeader className="p-5 pb-2 border-b-0">
            <CardTitle className="text-xs font-semibold text-slate-500 uppercase tracking-wider flex items-center justify-between gap-2">
              <span className="truncate">Provider Wallet</span>
              <Coins className="w-4 h-4 text-brand-700 shrink-0" />
            </CardTitle>
          </CardHeader>
          <CardContent className="p-5 pt-1 flex-1 flex flex-col justify-between">
            <div className="text-2xl font-extrabold text-slate-900 tabular-nums">
              {formatCurrency(providerVerified, 'INR')}
            </div>
            <p className="text-[11px] text-slate-500 mt-1.5">Verified provider funding balance</p>
          </CardContent>
        </Card>

        <Card className="border-l-4 border-l-emerald-600 shadow-sm flex flex-col justify-between h-full">
          <CardHeader className="p-5 pb-2 border-b-0">
            <CardTitle className="text-xs font-semibold text-slate-500 uppercase tracking-wider flex items-center justify-between gap-2">
              <span className="truncate">Unallocated Pool</span>
              <TrendingUp className="w-4 h-4 text-emerald-600 shrink-0" />
            </CardTitle>
          </CardHeader>
          <CardContent className="p-5 pt-1 flex-1 flex flex-col justify-between">
            <div className="text-2xl font-extrabold text-emerald-600 tabular-nums">
              {formatCurrency(unallocatedPool, 'INR')}
            </div>
            <p className="text-[11px] text-slate-500 mt-1.5">Available for B2B internal allocation</p>
          </CardContent>
        </Card>

        <Card className="border-l-4 border-l-purple-600 shadow-sm flex flex-col justify-between h-full">
          <CardHeader className="p-5 pb-2 border-b-0">
            <CardTitle className="text-xs font-semibold text-slate-500 uppercase tracking-wider flex items-center justify-between gap-2">
              <span className="truncate">Distributed Wallets</span>
              <Send className="w-4 h-4 text-purple-600 shrink-0" />
            </CardTitle>
          </CardHeader>
          <CardContent className="p-5 pt-1 flex-1 flex flex-col justify-between">
            <div className="text-2xl font-extrabold text-purple-700 tabular-nums">
              {formatCurrency(totalBusinessWallets, 'INR')}
            </div>
            <p className="text-[11px] text-slate-500 mt-1.5">Active B2B business wallet liability</p>
          </CardContent>
        </Card>

        <Card className="border-l-4 border-l-amber-500 shadow-sm flex flex-col justify-between h-full">
          <CardHeader className="p-5 pb-2 border-b-0">
            <CardTitle className="text-xs font-semibold text-slate-500 uppercase tracking-wider flex items-center justify-between gap-2">
              <span className="truncate">Gross Markup Revenue</span>
              <Plane className="w-4 h-4 text-amber-600 shrink-0" />
            </CardTitle>
          </CardHeader>
          <CardContent className="p-5 pt-1 flex-1 flex flex-col justify-between">
            <div className="text-2xl font-extrabold text-slate-900 tabular-nums">
              {formatCurrency(grossMarkupRevenue, 'INR')}
            </div>
            <p className="text-[11px] text-slate-500 mt-1.5">
              Consolidator margin · {ticketedBookings} ticketed
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Operational Highlights & Fast Navigation */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 lg:gap-5">
        <Card className="bg-white flex flex-col h-full">
          <CardHeader className="p-5 pb-3">
            <CardTitle className="text-sm font-bold text-slate-900 flex items-center justify-between gap-2">
              <span>Travel Agencies</span>
              <Building2 className="w-4 h-4 text-brand-700 shrink-0" />
            </CardTitle>
          </CardHeader>
          <CardContent className="p-5 pt-4 flex-1 flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-3xl font-extrabold text-slate-900 tabular-nums">
                  {activeAgencies}
                </span>
                <Badge variant="outline">Configured Markups</Badge>
              </div>
              <p className="text-xs text-slate-500 leading-relaxed">
                Dedicated internal wallet accounts with autonomous flight booking capability.
              </p>
            </div>
            <Link href="/admin/business-accounts?type=TRAVEL_AGENCY" className="block mt-auto">
              <Button size="sm" variant="outline" className="w-full">
                Manage Travel Agencies
              </Button>
            </Link>
          </CardContent>
        </Card>

        <Card className="bg-white flex flex-col h-full">
          <CardHeader className="p-5 pb-3">
            <CardTitle className="text-sm font-bold text-slate-900 flex items-center justify-between gap-2">
              <span>Corporate Accounts</span>
              <Users className="w-4 h-4 text-emerald-600 shrink-0" />
            </CardTitle>
          </CardHeader>
          <CardContent className="p-5 pt-4 flex-1 flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-3xl font-extrabold text-slate-900 tabular-nums">
                  {activeCorporates}
                </span>
                <Badge variant="outline">Corporate Rates</Badge>
              </div>
              <p className="text-xs text-slate-500 leading-relaxed">
                Corporate travel desks utilizing pre-funded organizational wallet balances.
              </p>
            </div>
            <Link href="/admin/business-accounts?type=CORPORATE" className="block mt-auto">
              <Button size="sm" variant="outline" className="w-full">
                Manage Corporate Accounts
              </Button>
            </Link>
          </CardContent>
        </Card>

        <Card className="bg-white flex flex-col h-full">
          <CardHeader className="p-5 pb-3">
            <CardTitle className="text-sm font-bold text-slate-900 flex items-center justify-between gap-2">
              <span>Bookings Overview</span>
              <Plane className="w-4 h-4 text-blue-600 shrink-0" />
            </CardTitle>
          </CardHeader>
          <CardContent className="p-5 pt-4 flex-1 flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-3xl font-extrabold text-slate-900 tabular-nums">
                  {totalBookings}
                </span>
                <Badge variant="success">{ticketedBookings} Ticketed</Badge>
              </div>
              <p className="text-xs text-slate-500 leading-relaxed">
                Live ticketing with separated provider fare, customer selling price, and markup revenue.
              </p>
            </div>
            <Link href="/admin/bookings" className="block mt-auto">
              <Button size="sm" variant="outline" className="w-full">
                View All Flight Bookings
              </Button>
            </Link>
          </CardContent>
        </Card>
      </div>

      {/* Background Reconciliation & Cleanup Workers Monitor */}
      <Card className="bg-white shadow-sm">
        <CardHeader className="p-5 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="min-w-0">
            <CardTitle className="text-sm font-bold text-slate-900">
              Background Workers &amp; Reconciliation Queues
            </CardTitle>
            <p className="text-xs text-slate-500 mt-1">
              Automated pending booking reconciliation and expired draft wallet reservation cleanup (BullMQ + Redis).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              size="sm"
              variant="outline"
              isLoading={sweepRunning === 'reconciliation'}
              disabled={sweepRunning !== null}
              onClick={() => handleRunSweep('reconciliation')}
            >
              {sweepRunning !== 'reconciliation' && <RefreshCw className="w-3.5 h-3.5 shrink-0" />}
              <span>
                {sweepRunning === 'reconciliation'
                  ? 'Reconciling...'
                  : 'Run Pending Reconciliation'}
              </span>
            </Button>
            <Button
              size="sm"
              variant="outline"
              isLoading={sweepRunning === 'expired-cleanup'}
              disabled={sweepRunning !== null}
              onClick={() => handleRunSweep('expired-cleanup')}
            >
              {sweepRunning !== 'expired-cleanup' && <Clock className="w-3.5 h-3.5 shrink-0" />}
              <span>
                {sweepRunning === 'expired-cleanup'
                  ? 'Cleaning...'
                  : 'Run Expired Draft Cleanup'}
              </span>
            </Button>
          </div>
        </CardHeader>
        <CardContent className="p-5 space-y-4">
          {sweepNotice && (
            <div
              className={`p-3.5 rounded-xl border text-xs flex items-start gap-2 ${
                sweepNotice.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-rose-50 border-rose-200 text-rose-800'
              }`}
            >
              {sweepNotice.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              )}
              <span>{sweepNotice.text}</span>
            </div>
          )}

          {Array.isArray(queueStatus?.queues) && queueStatus.queues.length > 0 ? (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
              {queueStatus.queues.map((q: any) => (
                <div
                  key={q.name}
                  className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-3 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono font-bold text-slate-900 truncate">{q.name}</span>
                    <Badge variant={q.connected ? 'success' : 'warning'} className="text-[10px]">
                      {q.connected ? 'Redis Connected' : 'Redis Offline (Direct Mode)'}
                    </Badge>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-center">
                    <div className="bg-white rounded-lg p-2 border border-slate-100">
                      <span className="block text-[10px] text-slate-400">Waiting</span>
                      <span className="font-bold text-slate-800 tabular-nums">
                        {q.counts?.waiting ?? 0}
                      </span>
                    </div>
                    <div className="bg-white rounded-lg p-2 border border-slate-100">
                      <span className="block text-[10px] text-slate-400">Active</span>
                      <span className="font-bold text-brand-700 tabular-nums">
                        {q.counts?.active ?? 0}
                      </span>
                    </div>
                    <div className="bg-white rounded-lg p-2 border border-slate-100">
                      <span className="block text-[10px] text-slate-400">Done</span>
                      <span className="font-bold text-emerald-700 tabular-nums">
                        {q.counts?.completed ?? 0}
                      </span>
                    </div>
                    <div className="bg-white rounded-lg p-2 border border-slate-100">
                      <span className="block text-[10px] text-slate-400">Failed</span>
                      <span className="font-bold text-rose-600 tabular-nums">
                        {q.counts?.failed ?? 0}
                      </span>
                    </div>
                    <div className="bg-white rounded-lg p-2 border border-slate-100 col-span-2 sm:col-span-1">
                      <span className="block text-[10px] text-slate-400">Stalled</span>
                      <span className="font-bold text-amber-600 tabular-nums">
                        {q.stalledCount ?? 0}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-slate-500">
              {isLoading
                ? 'Loading queue telemetry...'
                : 'No background queue telemetry reported by the server.'}
            </p>
          )}
        </CardContent>
      </Card>

      {/* Quick Action Bar */}
      <div className="bg-gradient-to-r from-slate-900 to-brand-900 p-5 sm:p-6 rounded-2xl text-white flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="min-w-0">
          <h3 className="text-base font-bold">Fast Operational Workflows</h3>
          <p className="text-xs text-slate-300 mt-0.5">
            Execute verified provider top-ups, allocate agency credits, or adjust account-specific markups.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <Link href="/admin/provider-wallet">
            <Button
              size="sm"
              className="bg-white text-slate-900 hover:bg-slate-100 active:bg-slate-200 font-semibold"
            >
              <Coins className="w-3.5 h-3.5 shrink-0" />
              <span>Deposit to Provider</span>
            </Button>
          </Link>
          <Link href="/admin/wallet-allocations">
            <Button size="sm" variant="secondary" className="font-semibold">
              <Send className="w-3.5 h-3.5 shrink-0" />
              <span>Allocate Funds</span>
            </Button>
          </Link>
          <Link href="/admin/business-accounts">
            <Button
              size="sm"
              variant="ghost"
              className="border border-white/30 text-white hover:bg-white/10 active:bg-white/20 font-semibold"
            >
              <PlusCircle className="w-3.5 h-3.5 shrink-0" />
              <span>Create B2B Account</span>
            </Button>
          </Link>
        </div>
      </div>
    </div>
  );
}
