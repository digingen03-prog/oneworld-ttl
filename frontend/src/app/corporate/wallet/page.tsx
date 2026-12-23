'use client';

import React, { useEffect, useState } from 'react';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Wallet,
  ShieldCheck,
  History,
  ArrowUpRight,
  ArrowDownLeft,
  RefreshCw,
  Building,
  FileDown,
} from 'lucide-react';
import {
  formatCurrency,
  formatDate,
  safeArray,
  unwrapData,
  extractBusinessAccount,
  extractWalletBalances,
} from '@/lib/utils';
import { apiClient } from '@/lib/api-client';

export default function CorporateWalletPage() {
  const [wallet, setWallet] = useState<any>(null);
  const [transactions, setTransactions] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const fetchWallet = async () => {
    setIsLoading(true);
    try {
      const [walletRes, txRes]: [any, any] = await Promise.all([
        apiClient.get('/business-wallet'),
        apiClient.get('/business-wallet/transactions'),
      ]);
      setWallet(unwrapData(walletRes, null));
      setTransactions(safeArray(txRes));
    } catch (err: any) {
      console.error('Failed to load corporate wallet', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchWallet();
  }, []);

  const escapeCsvCell = (val: unknown) => {
    const raw = String(val ?? '');
    const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
    return `"${safe.replace(/"/g, '""')}"`;
  };

  const handleDownloadStatement = () => {
    const csvRows = [
      'Date,Type,Amount,Currency,Balance After,Reference,Description',
      ...transactions.map((t) =>
        [
          t.createdAt,
          t.type,
          t.amount,
          t.currency || 'INR',
          t.balanceAfter ?? '',
          t.reference ?? '',
          t.description ?? t.notes ?? '',
        ]
          .map(escapeCsvCell)
          .join(','),
      ),
    ].join('\n');

    const blob = new Blob([csvRows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `corporate-statement-${bAccount?.code || 'wallet'}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const bAccount = extractBusinessAccount(null, wallet);
  const { availableBalance, reservedBalance, currency } = extractWalletBalances(wallet, bAccount);

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Corporate Travel Wallet & Ledger</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Internal corporate credit allocation maintained by ONE WORLD Tours and Travel.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Button variant="outline" size="sm" onClick={fetchWallet} disabled={isLoading}>
            <RefreshCw className={`w-4 h-4 shrink-0 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={handleDownloadStatement}
            disabled={transactions.length === 0}
          >
            <FileDown className="w-4 h-4 shrink-0" />
            <span>Download Statement</span>
          </Button>
        </div>
      </div>

      {/* Account Info Banner */}
      {bAccount && (
        <div className="p-4 bg-slate-900 text-white rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm">
          <div className="flex items-center space-x-3">
            <Building className="w-5 h-5 text-purple-400" />
            <div>
              <span className="font-bold text-sm block">{bAccount.name}</span>
              <span className="text-xs text-slate-400">
                {bAccount.code ? (
                  <>
                    Corporate ID: <span className="font-mono text-purple-300 font-bold">{bAccount.code}</span> •{' '}
                  </>
                ) : null}
                Type: {bAccount.type}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Balance Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
        <Card className="bg-slate-900 text-white p-6 shadow-sm border-l-4 border-l-purple-600">
          <div className="space-y-1">
            <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
              Available Corporate Travel Budget
            </span>
            <div className="text-4xl font-extrabold text-white">
              {formatCurrency(availableBalance, currency)}
            </div>
          </div>
          <p className="text-xs text-slate-400 mt-4 flex items-center">
            <ShieldCheck className="w-3.5 h-3.5 mr-1.5 text-emerald-400" />
            Available for employee flight bookings without card payments
          </p>
        </Card>

        <Card className="p-6 bg-white shadow-sm border-l-4 border-l-amber-500">
          <div className="space-y-1">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Reserved in Active Ticketing
            </span>
            <div className="text-4xl font-extrabold text-slate-900">
              {formatCurrency(reservedBalance, currency)}
            </div>
          </div>
          <p className="text-xs text-slate-400 mt-4">
            Held during provider payment settlement; released upon confirmation
          </p>
        </Card>
      </div>

      {/* Transactions Ledger Table */}
      <Card className="shadow-sm">
        <CardHeader className="border-b border-slate-100 pb-4">
          <CardTitle className="text-base font-bold text-slate-900 flex items-center">
            <History className="w-4 h-4 mr-2 text-slate-700" />
            Corporate Expense Statement ({transactions.length})
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                <tr>
                  <th className="px-6 py-3">Date</th>
                  <th className="px-6 py-3">Type</th>
                  <th className="px-6 py-3">Reference</th>
                  <th className="px-6 py-3">Amount</th>
                  <th className="px-6 py-3">Balance After</th>
                  <th className="px-6 py-3">Remarks</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {isLoading ? (
                  <tr>
                    <td colSpan={6} className="px-6 py-8 text-center text-slate-400 text-xs">
                      Loading corporate transactions...
                    </td>
                  </tr>
                ) : transactions.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-6 py-12 text-center text-slate-400 text-xs">
                      <div className="w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center mx-auto text-slate-400 mb-2">
                        <History className="w-5 h-5" />
                      </div>
                      No corporate transaction activity recorded yet.
                    </td>
                  </tr>
                ) : (
                  transactions.map((tx) => {
                    const isCredit =
                      tx.type === 'ALLOCATION_CREDIT' ||
                      tx.type === 'PROVIDER_FUNDED_ALLOCATION' ||
                      tx.type === 'REFUND_CREDIT' ||
                      tx.type === 'TOPUP' ||
                      tx.type === 'RESERVATION_RELEASE';

                    return (
                      <tr key={tx.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="px-6 py-4 text-xs font-medium text-slate-600 whitespace-nowrap">
                          {formatDate(tx.createdAt)}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center text-xs font-bold px-2 py-0.5 rounded-full ${
                              isCredit
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : 'bg-rose-50 text-rose-700 border border-rose-200'
                            }`}
                          >
                            {isCredit ? (
                              <ArrowDownLeft className="w-3 h-3 mr-1" />
                            ) : (
                              <ArrowUpRight className="w-3 h-3 mr-1" />
                            )}
                            {tx.type.replace(/_/g, ' ')}
                          </span>
                        </td>
                        <td className="px-6 py-4 text-xs font-mono font-medium text-slate-700">
                          {tx.reference || '—'}
                        </td>
                        <td
                          className={`px-6 py-4 text-sm font-bold whitespace-nowrap ${
                            isCredit ? 'text-emerald-600' : 'text-rose-600'
                          }`}
                        >
                          {isCredit ? '+' : '-'}
                          {formatCurrency(tx.amount, tx.currency || 'INR')}
                        </td>
                        <td className="px-6 py-4 text-xs font-bold font-mono text-slate-800 whitespace-nowrap">
                          {tx.balanceAfter !== undefined && tx.balanceAfter !== null
                            ? formatCurrency(tx.balanceAfter, tx.currency || 'INR')
                            : '—'}
                        </td>
                        <td className="px-6 py-4 text-xs text-slate-500 max-w-xs truncate">
                          {tx.description || tx.notes || '—'}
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
    </div>
  );
}
