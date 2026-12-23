'use client';

import React, { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { apiClient } from '@/lib/api-client';
import { formatCurrency } from '@/lib/utils';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Coins,
  RefreshCw,
  ShieldCheck,
  XCircle,
  X,
} from 'lucide-react';

type AdminTab = 'cancellations' | 'refunds' | 'flight-changes' | 'schedule-changes';

function badgeVariant(status?: string): 'success' | 'danger' | 'warning' | 'default' {
  const s = (status || '').toUpperCase();
  if (['COMPLETED', 'CANCELLED', 'RESOLVED', 'SETTLED'].includes(s)) return 'success';
  if (['FAILED', 'REJECTED', 'ESCALATED'].includes(s)) return 'danger';
  if (
    [
      'PENDING',
      'PROCESSING',
      'PENDING_VERIFICATION',
      'PENDING_ADMIN_ASSISTANCE',
      'RECONCILIATION_REQUIRED',
      'OPEN',
      'IN_PROGRESS',
      'AWAITING_PROVIDER',
      'REQUESTED',
    ].includes(s)
  ) {
    return 'warning';
  }
  return 'default';
}

export default function AdminPostBookingPage() {
  const [activeTab, setActiveTab] = useState<AdminTab>('cancellations');
  const [overview, setOverview] = useState<any>(null);
  const [cancellations, setCancellations] = useState<any[]>([]);
  const [refunds, setRefunds] = useState<any[]>([]);
  const [flightChanges, setFlightChanges] = useState<any[]>([]);
  const [scheduleChanges, setScheduleChanges] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [resolveTarget, setResolveTarget] = useState<any | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null,
  );

  // Modal for completing verified flight change
  const [completingChange, setCompletingChange] = useState<any>(null);
  const [newPnr, setNewPnr] = useState('');
  const [newTicketNumbersText, setNewTicketNumbersText] = useState('');
  const [adminNotes, setAdminNotes] = useState('');
  const [verifiedProviderOutcome, setVerifiedProviderOutcome] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [ov, cx, rf, fc, sc]: any[] = await Promise.all([
        apiClient.get('/admin/post-booking/overview'),
        apiClient.get('/admin/post-booking/cancellations'),
        apiClient.get('/admin/post-booking/refunds'),
        apiClient.get('/admin/post-booking/flight-changes'),
        apiClient.get('/admin/post-booking/schedule-changes'),
      ]);
      setOverview(ov?.data || ov);
      setCancellations((cx?.data || cx)?.items || []);
      setRefunds((rf?.data || rf)?.items || []);
      setFlightChanges((fc?.data || fc)?.items || []);
      setScheduleChanges((sc?.data || sc)?.items || []);
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Failed to load post-booking queues.' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const runAction = async (key: string, fn: () => Promise<any>, successMsg: string): Promise<boolean> => {
    setBusyAction(key);
    setFeedback(null);
    try {
      const res = await fn();
      const data = res?.data || res;
      setFeedback({
        type: 'success',
        text: data?.message || successMsg,
      });
      await loadAll();
      return true;
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Operation failed.' });
      return false;
    } finally {
      setBusyAction(null);
    }
  };

  const handleCompleteFlightChangeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!completingChange || !verifiedProviderOutcome) return;

    const tickets = newTicketNumbersText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const ok = await runAction(
      `complete-fc:${completingChange.id}`,
      () =>
        apiClient.post(`/admin/post-booking/flight-changes/${completingChange.id}/complete`, {
          newTboPnr: newPnr.trim() || undefined,
          verifiedProviderOutcome: true,
          newTicketNumbers: tickets.length > 0 ? tickets : undefined,
          adminNotes: adminNotes.trim() || undefined,
        }),
      `Flight change ${completingChange.reference} marked COMPLETED with verified provider outcome.`,
    );
    if (ok) {
      setCompletingChange(null);
      setNewPnr('');
      setNewTicketNumbersText('');
      setAdminNotes('');
      setVerifiedProviderOutcome(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Post-Booking Operations & Refunds
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Manage flight cancellations, gateway/wallet refunds, reschedules, and airline schedule changes with verified provider reconciliation.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={busyAction === 'sync-sched'}
            onClick={() =>
              runAction(
                'sync-sched',
                () => apiClient.post('/admin/post-booking/schedule-changes/sync'),
                'Airline schedule-change sync sweep completed.',
              )
            }
          >
            <CalendarClock className="w-4 h-4 mr-1.5" />
            Sync Schedule Changes
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={busyAction === 'reconcile-cxl'}
            onClick={() =>
              runAction(
                'reconcile-cxl',
                () => apiClient.post('/admin/queues/trigger/cancellations'),
                'Pending cancellation reconciliation sweep executed.',
              )
            }
          >
            <ShieldCheck className="w-4 h-4 mr-1.5" />
            Reconcile Pending
          </Button>
          <Button variant="outline" size="sm" onClick={loadAll} disabled={loading}>
            <RefreshCw className={`w-4 h-4 mr-1.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        </div>
      </div>

      {/* Feedback */}
      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-medium flex items-center gap-2 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* KPI Overview */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        {[
          {
            label: 'Pending Cancellations',
            value: overview?.pendingCancellations ?? 0,
            icon: XCircle,
            tone: 'text-rose-700',
          },
          {
            label: 'Pending Refunds',
            value: overview?.pendingRefunds ?? 0,
            icon: Coins,
            tone: 'text-amber-700',
          },
          {
            label: 'Active Reschedules',
            value: overview?.pendingFlightChanges ?? 0,
            icon: CalendarClock,
            tone: 'text-brand-700',
          },
          {
            label: 'Open Schedule Changes',
            value: overview?.openScheduleChanges ?? 0,
            icon: AlertTriangle,
            tone: 'text-amber-700',
          },
          {
            label: 'Failed / Recon Needed',
            value: overview?.failedOperations ?? 0,
            icon: ShieldCheck,
            tone: 'text-rose-700',
          },
        ].map((kpi) => {
          const Icon = kpi.icon;
          return (
            <Card key={kpi.label}>
              <CardContent className="p-4">
                <div className="flex items-center justify-between text-xs text-slate-500 font-semibold">
                  <span>{kpi.label}</span>
                  <Icon className={`w-4 h-4 ${kpi.tone}`} />
                </div>
                <p className="text-2xl font-extrabold text-slate-900 mt-1.5">{kpi.value}</p>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Tabs */}
      <div className="flex border-b border-slate-200 gap-2 overflow-x-auto">
        {[
          { id: 'cancellations' as const, label: `Cancellations (${cancellations.length})` },
          { id: 'refunds' as const, label: `Refunds (${refunds.length})` },
          { id: 'flight-changes' as const, label: `Flight Changes (${flightChanges.length})` },
          { id: 'schedule-changes' as const, label: `Airline Schedule Changes (${scheduleChanges.length})` },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`px-4 py-2.5 text-xs font-bold border-b-2 whitespace-nowrap transition-colors ${
              activeTab === tab.id
                ? 'border-brand-700 text-brand-800'
                : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* CANCELLATIONS TABLE */}
      {activeTab === 'cancellations' && (
        <Card>
          <CardContent className="p-0 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase font-semibold">
                <tr>
                  <th className="px-4 py-3">Cancel Ref</th>
                  <th className="px-4 py-3">Booking / PNR</th>
                  <th className="px-4 py-3">Account</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Refund (Est / Conf)</th>
                  <th className="px-4 py-3">TBO CR ID / Credit Note</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {cancellations.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-10 text-center text-slate-400">
                      No cancellation requests recorded.
                    </td>
                  </tr>
                ) : (
                  cancellations.map((c) => (
                    <tr key={c.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-mono font-bold text-slate-900">{c.reference}</td>
                      <td className="px-4 py-3">
                        <Link
                          href={`/bookings/${encodeURIComponent(c.bookingReference || '')}`}
                          className="font-mono font-bold text-brand-700 hover:underline block"
                        >
                          {c.bookingReference}
                        </Link>
                        <span className="text-[11px] text-slate-500 font-mono">
                          PNR: {c.tboPnr || '—'}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span className="font-semibold text-slate-800 block">{c.accountName}</span>
                        <span className="text-[10px] text-slate-500">{c.accountType}</span>
                      </td>
                      <td className="px-4 py-3">
                        <span className="block font-medium">{c.cancellationType}</span>
                        <span className="text-[10px] text-slate-500">
                          {c.isPartial ? 'Partial' : 'Full'}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-bold text-emerald-700">
                        {formatCurrency(
                          c.confirmedCustomerRefund ?? c.estimatedRefundAmount ?? 0,
                          c.currency || 'INR',
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] text-slate-600">
                        {c.tboChangeRequestId || '—'}
                        {c.tboCreditNoteNo ? ` / CN: ${c.tboCreditNoteNo}` : ''}
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={badgeVariant(c.status)}>{c.status}</Badge>
                      </td>
                      <td className="px-4 py-3 text-right">
                        {['PENDING_VERIFICATION', 'IN_PROGRESS', 'REQUESTED'].includes(c.status) && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-[11px]"
                            disabled={busyAction === `reconcile-cxl:${c.id}`}
                            onClick={() =>
                              runAction(
                                `reconcile-cxl:${c.id}`,
                                () =>
                                  apiClient.post(`/admin/post-booking/cancellations/${c.id}/reconcile`),
                                `Cancellation ${c.reference} reconciled.`,
                              )
                            }
                          >
                            Reconcile
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}

      {/* REFUNDS TABLE */}
      {activeTab === 'refunds' && (
        <Card>
          <CardContent className="p-0 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase font-semibold">
                <tr>
                  <th className="px-4 py-3">Refund Ref</th>
                  <th className="px-4 py-3">Booking</th>
                  <th className="px-4 py-3">Account</th>
                  <th className="px-4 py-3">Destination</th>
                  <th className="px-4 py-3">Customer Refund</th>
                  <th className="px-4 py-3">Provider Credit</th>
                  <th className="px-4 py-3">Ledger / Gateway Ref</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {refunds.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="px-4 py-10 text-center text-slate-400">
                      No refunds recorded.
                    </td>
                  </tr>
                ) : (
                  refunds.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-mono font-bold text-slate-900">{r.reference}</td>
                      <td className="px-4 py-3">
                        <Link
                          href={`/bookings/${encodeURIComponent(r.bookingReference || '')}`}
                          className="font-mono font-bold text-brand-700 hover:underline"
                        >
                          {r.bookingReference}
                        </Link>
                      </td>
                      <td className="px-4 py-3">
                        <span className="font-semibold block">{r.accountName}</span>
                        <span className="text-[10px] text-slate-500">{r.accountType}</span>
                      </td>
                      <td className="px-4 py-3 font-semibold text-slate-700">{r.destination}</td>
                      <td className="px-4 py-3 font-bold text-emerald-700">
                        {formatCurrency(r.amount, r.currency || 'INR')}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {r.providerRefundAmount !== null && r.providerRefundAmount !== undefined
                          ? formatCurrency(r.providerRefundAmount, r.currency || 'INR')
                          : '—'}
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] text-slate-600">
                        {r.ledgerTransactionRef || r.gatewayRefundId || '—'}
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={badgeVariant(r.status)}>{r.status}</Badge>
                      </td>
                      <td className="px-4 py-3 text-right">
                        {r.status !== 'COMPLETED' && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-[11px]"
                            disabled={busyAction === `reconcile-rf:${r.id}`}
                            onClick={() =>
                              runAction(
                                `reconcile-rf:${r.id}`,
                                () =>
                                  apiClient.post(`/admin/post-booking/refunds/${r.id}/action`, {
                                    action: 'RECONCILE',
                                  }),
                                `Refund ${r.reference} reconciliation checked.`,
                              )
                            }
                          >
                            Reconcile
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}

      {/* FLIGHT CHANGES TABLE */}
      {activeTab === 'flight-changes' && (
        <Card>
          <CardContent className="p-0 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase font-semibold">
                <tr>
                  <th className="px-4 py-3">Change Ref</th>
                  <th className="px-4 py-3">Booking / PNR</th>
                  <th className="px-4 py-3">Account</th>
                  <th className="px-4 py-3">Fare Diff / Payable</th>
                  <th className="px-4 py-3">Refund Due</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {flightChanges.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-slate-400">
                      No flight reschedule requests recorded.
                    </td>
                  </tr>
                ) : (
                  flightChanges.map((fc) => (
                    <tr key={fc.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-mono font-bold text-slate-900">
                        {fc.reference}
                      </td>
                      <td className="px-4 py-3">
                        <Link
                          href={`/bookings/${encodeURIComponent(fc.bookingReference || '')}`}
                          className="font-mono font-bold text-brand-700 hover:underline block"
                        >
                          {fc.bookingReference}
                        </Link>
                        <span className="text-[11px] font-mono text-slate-500">
                          PNR: {fc.newTboPnr || fc.tboPnr || '—'}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span className="font-semibold block">{fc.accountName}</span>
                        <span className="text-[10px] text-slate-500">{fc.accountType}</span>
                      </td>
                      <td className="px-4 py-3 font-bold text-slate-900">
                        {formatCurrency(fc.amountPayable || 0, fc.currency || 'INR')}
                      </td>
                      <td className="px-4 py-3 font-bold text-emerald-700">
                        {formatCurrency(fc.refundDue || 0, fc.currency || 'INR')}
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={badgeVariant(fc.status)}>{fc.status}</Badge>
                      </td>
                      <td className="px-3 py-3 text-right">
                        <div className="flex flex-wrap justify-end gap-1.5">
                        {fc.tboChangeRequestId && fc.status === 'PENDING_VERIFICATION' && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-[11px]"
                            isLoading={busyAction === `reconcile-fc:${fc.id}`}
                            disabled={Boolean(busyAction)}
                            onClick={() =>
                              runAction(
                                `reconcile-fc:${fc.id}`,
                                () =>
                                  apiClient.post(
                                    `/admin/post-booking/flight-changes/${fc.id}/reconcile`,
                                  ),
                                `Flight change ${fc.reference} reconciled.`,
                              )
                            }
                          >
                            Poll TBO
                          </Button>
                        )}
                        {['PENDING_ADMIN_ASSISTANCE', 'PENDING_VERIFICATION'].includes(
                          fc.status,
                        ) && (
                          <Button
                            size="sm"
                            className="h-7 text-[11px]"
                            onClick={() => {
                              setCompletingChange(fc);
                              setNewPnr(fc.tboPnr || '');
                              setVerifiedProviderOutcome(false);
                            }}
                          >
                            Complete Verified
                          </Button>
                        )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}

      {/* AIRLINE SCHEDULE CHANGES TABLE */}
      {activeTab === 'schedule-changes' && (
        <Card>
          <CardContent className="p-0 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase font-semibold">
                <tr>
                  <th className="px-4 py-3">Ref</th>
                  <th className="px-4 py-3">Booking / PNR</th>
                  <th className="px-4 py-3">Account</th>
                  <th className="px-4 py-3">Change Type</th>
                  <th className="px-4 py-3">Customer Decision</th>
                  <th className="px-4 py-3">Admin Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {scheduleChanges.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-slate-400">
                      No airline schedule changes detected.
                    </td>
                  </tr>
                ) : (
                  scheduleChanges.map((sc) => (
                    <tr key={sc.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-mono font-bold text-slate-900">
                        {sc.reference}
                      </td>
                      <td className="px-4 py-3">
                        <Link
                          href={`/bookings/${encodeURIComponent(sc.bookingReference || '')}`}
                          className="font-mono font-bold text-brand-700 hover:underline block"
                        >
                          {sc.bookingReference}
                        </Link>
                        <span className="text-[11px] font-mono text-slate-500">
                          PNR: {sc.providerPnr || sc.tboPnr || '—'}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span className="font-semibold block">{sc.accountName}</span>
                        <span className="text-[10px] text-slate-500">{sc.accountType}</span>
                      </td>
                      <td className="px-4 py-3">
                        <span className="font-semibold text-amber-800 block">
                          {sc.changeType.replace(/_/g, ' ')}
                        </span>
                        {sc.involuntaryWaiverEligible && (
                          <span className="text-[10px] text-emerald-700 font-semibold">
                            Involuntary Waiver Eligible
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant="default">{sc.customerDecision}</Badge>
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={badgeVariant(sc.adminStatus)}>{sc.adminStatus}</Badge>
                      </td>
                      <td className="px-3 py-3 text-right">
                        <div className="flex flex-wrap justify-end gap-1.5">
                        {sc.adminStatus !== 'RESOLVED' && (
                          <>
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 text-[11px]"
                              isLoading={busyAction === `sc-prog:${sc.id}`}
                              disabled={Boolean(busyAction)}
                              onClick={() =>
                                runAction(
                                  `sc-prog:${sc.id}`,
                                  () =>
                                    apiClient.patch(
                                      `/admin/post-booking/schedule-changes/${sc.id}`,
                                      { adminStatus: 'AWAITING_PROVIDER' },
                                    ),
                                  `Marked ${sc.reference} Awaiting Provider.`,
                                )
                              }
                            >
                              Awaiting Provider
                            </Button>
                            <Button
                              size="sm"
                              className="h-7 text-[11px]"
                              isLoading={busyAction === `sc-resolve:${sc.id}`}
                              disabled={Boolean(busyAction)}
                              onClick={() => setResolveTarget(sc)}
                            >
                              Verify &amp; Resolve
                            </Button>
                          </>
                        )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}

      {/* Modal: Complete Verified Flight Change */}
      {completingChange && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50">
              <h3 className="font-bold text-sm text-slate-900">
                Complete Verified Flight Reschedule ({completingChange.reference})
              </h3>
              <button
                type="button"
                onClick={() => setCompletingChange(null)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCompleteFlightChangeSubmit} className="p-6 space-y-4 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Updated Provider PNR (if changed)
                </label>
                <input
                  type="text"
                  value={newPnr}
                  onChange={(e) => setNewPnr(e.target.value)}
                  placeholder="e.g. ABC123"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Reissued Ticket Numbers (comma-separated, preserves old ticket history)
                </label>
                <input
                  type="text"
                  value={newTicketNumbersText}
                  onChange={(e) => setNewTicketNumbersText(e.target.value)}
                  placeholder="e.g. 098-1234567890, 098-1234567891"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Operations Notes</label>
                <textarea
                  rows={2}
                  value={adminNotes}
                  onChange={(e) => setAdminNotes(e.target.value)}
                  placeholder="Verified against TBO booking details / airline reissue desk."
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <label className="flex items-start gap-2.5 p-3 rounded-lg bg-amber-50 border border-amber-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={verifiedProviderOutcome}
                  onChange={(e) => setVerifiedProviderOutcome(e.target.checked)}
                  className="mt-0.5 rounded border-amber-400"
                />
                <span className="text-amber-950 font-medium">
                  I confirm that the revised itinerary and reissued ticket status have been verified
                  directly with TBO / the operating airline.
                </span>
              </label>

              <div className="flex flex-wrap justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={Boolean(busyAction)}
                  onClick={() => setCompletingChange(null)}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  isLoading={Boolean(completingChange && busyAction === `complete-fc:${completingChange.id}`)}
                  disabled={!verifiedProviderOutcome || Boolean(busyAction)}
                >
                  Finalize Reschedule &amp; Notify Customer
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(resolveTarget)}
        title={`Verify & Resolve Schedule Change ${resolveTarget?.reference || ''}?`}
        description="Confirm that the updated airline itinerary or involuntary refund has been verified directly with the operating carrier / TBO before closing this case."
        confirmLabel="Verify & Resolve"
        variant="primary"
        isLoading={Boolean(resolveTarget && busyAction === `sc-resolve:${resolveTarget.id}`)}
        onConfirm={async () => {
          if (!resolveTarget) return;
          const ok = await runAction(
            `sc-resolve:${resolveTarget.id}`,
            () =>
              apiClient.patch(`/admin/post-booking/schedule-changes/${resolveTarget.id}`, {
                adminStatus: 'RESOLVED',
                verifiedProviderOutcome: true,
                adminNotes: 'Provider outcome verified by Super Admin.',
              }),
            `Schedule change ${resolveTarget.reference} resolved with verified provider outcome.`,
          );
          if (ok) setResolveTarget(null);
        }}
        onCancel={() => setResolveTarget(null)}
      />
    </div>
  );
}
