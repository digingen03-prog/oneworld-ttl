'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { CreditCard, RefreshCw, ExternalLink, RotateCcw } from 'lucide-react';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { apiClient } from '@/lib/api-client';
import { formatCurrency, formatDate, safeArray } from '@/lib/utils';

export default function CustomerPaymentsPage() {
  const [payments, setPayments] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchPayments = async () => {
    setLoading(true);
    setError(null);
    try {
      const res: any = await apiClient.get('/payments/my');
      setPayments(safeArray(res));
    } catch (err: any) {
      setError(err?.message || 'Unable to load payment history.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPayments();
  }, []);

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <CreditCard className="w-6 h-6 text-brand-700" />
            <span>Payments & Refunds</span>
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            View your online payment receipts, transaction references, and refund statuses.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={fetchPayments} disabled={loading}>
          <RefreshCw className={`w-4 h-4 mr-2 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </Button>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">
          {error}
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Payment History ({payments.length})</CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="py-10 text-center text-sm text-slate-500">Loading payments...</div>
          ) : payments.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500">
              No online payment records found yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead>
                  <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                    <th className="py-2.5 pr-3">Booking</th>
                    <th className="py-2.5 px-3">Date</th>
                    <th className="py-2.5 px-3">Gateway Reference</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3 text-right">Amount</th>
                    <th className="py-2.5 pl-3 text-right">Receipt</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {payments.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50/70 align-top">
                      <td className="py-3 pr-3">
                        <div className="font-mono font-semibold text-slate-900">
                          {p.bookingReference}
                        </div>
                        <div className="text-xs text-slate-500">{p.route}</div>
                        {p.refunds?.length > 0 && (
                          <div className="mt-1.5 space-y-1">
                            {p.refunds.map((r: any) => (
                              <div
                                key={r.id}
                                className="inline-flex items-center gap-1.5 text-[11px] bg-amber-50 text-amber-800 border border-amber-200 rounded px-2 py-0.5"
                              >
                                <RotateCcw className="w-3 h-3" />
                                <span>
                                  Refund {formatCurrency(r.amount, p.currency)} · {r.status}
                                  {r.gatewayRefundId ? ` (${r.gatewayRefundId})` : ''}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3 text-slate-600">{formatDate(p.createdAt)}</td>
                      <td className="py-3 px-3 font-mono text-xs text-slate-600">
                        <div>{p.gatewayPaymentId || p.gatewayOrderId || '-'}</div>
                        <div className="text-[11px] text-slate-400">{p.provider || p.method || 'HISTORICAL'}</div>
                      </td>
                      <td className="py-3 px-3">
                        <Badge
                          className={
                            p.status === 'SUCCESS'
                              ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                              : p.status === 'FAILED'
                                ? 'bg-red-100 text-red-800 border-red-200'
                                : 'bg-amber-100 text-amber-800 border-amber-200'
                          }
                        >
                          {p.status}
                        </Badge>
                      </td>
                      <td className="py-3 px-3 text-right font-semibold text-slate-900">
                        {formatCurrency(p.amount, p.currency || 'INR')}
                      </td>
                      <td className="py-3 pl-3 text-right">
                        <Link
                          href={`/bookings/${p.bookingReference}`}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:underline"
                        >
                          <span>View</span>
                          <ExternalLink className="w-3 h-3" />
                        </Link>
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
