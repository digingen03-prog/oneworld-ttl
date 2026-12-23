'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Layers,
  RefreshCw,
  Search,
  CheckCircle2,
  AlertTriangle,
  Lock,
  Eye,
  X,
  ChevronLeft,
  ChevronRight,
  Calendar,
  BookOpen,
  Filter,
  ShieldCheck,
} from 'lucide-react';
import { formatCurrency, safeArray } from '@/lib/utils';
import { apiClient } from '@/lib/api-client';

interface LedgerEntryItem {
  id: string;
  entryType: 'DEBIT' | 'CREDIT';
  amount: number;
  accountId: string;
  accountCode: string;
  accountName: string;
  accountType: string;
  currency: string;
  createdAt: string;
}

interface LedgerTransactionItem {
  id: string;
  reference: string;
  transactionType: string;
  description: string;
  postedAt: string;
  createdAt: string;
  debitTotal: number;
  creditTotal: number;
  isBalanced: boolean;
  reconciliationStatus: string;
  relatedBookingReference: string | null;
  relatedBookingStatus: string | null;
  currency: string;
  entryCount: number;
  entries: LedgerEntryItem[];
}

interface LedgerAccountItem {
  id: string;
  code: string;
  name: string;
  type: string;
  currency: string;
  entryCount: number;
  debitTotal: number;
  creditTotal: number;
  netBalance: number;
}

const TRANSACTION_TYPES = [
  { value: 'ALL', label: 'All Types' },
  { value: 'TOPUP', label: 'Provider Top-Up' },
  { value: 'ALLOCATION', label: 'Wallet Allocation' },
  { value: 'RESERVATION', label: 'Booking Reservation' },
  { value: 'SETTLEMENT', label: 'Ticket Settlement' },
  { value: 'RELEASE', label: 'Reservation Release' },
  { value: 'PAYMENT', label: 'Online Payment' },
  { value: 'REFUND', label: 'Refund Credit' },
  { value: 'ADJUSTMENT', label: 'Adjustment / Reversal' },
];

export default function AdminGeneralLedgerPage() {
  const [transactions, setTransactions] = useState<LedgerTransactionItem[]>([]);
  const [accounts, setAccounts] = useState<LedgerAccountItem[]>([]);
  const [summary, setSummary] = useState({
    totalTransactions: 0,
    totalDebits: 0,
    totalCredits: 0,
    netImbalance: 0,
    isReconciled: true,
  });
  const [pagination, setPagination] = useState({
    page: 1,
    limit: 20,
    totalCount: 0,
    totalPages: 1,
  });

  // Filters
  const [search, setSearch] = useState('');
  const [bookingReference, setBookingReference] = useState('');
  const [transactionType, setTransactionType] = useState('ALL');
  const [accountCode, setAccountCode] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(1);

  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedTx, setSelectedTx] = useState<LedgerTransactionItem | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [showAccountsPanel, setShowAccountsPanel] = useState(false);

  const fetchAccounts = useCallback(async () => {
    try {
      const res: any = await apiClient.get('/admin/ledger/accounts');
      setAccounts(safeArray(res?.data || res));
    } catch {
      // handled by main fetch error banner if unauthorized
    }
  }, []);

  const fetchTransactions = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      params.set('page', String(page));
      params.set('limit', '20');
      if (search.trim()) params.set('search', search.trim());
      if (bookingReference.trim()) params.set('bookingReference', bookingReference.trim());
      if (transactionType && transactionType !== 'ALL') params.set('type', transactionType);
      if (accountCode) params.set('accountCode', accountCode);
      if (dateFrom) params.set('dateFrom', dateFrom);
      if (dateTo) params.set('dateTo', dateTo);

      const res: any = await apiClient.get(`/admin/ledger/transactions?${params.toString()}`);
      const payload = res?.data || res || {};
      setTransactions(safeArray(payload.items));
      if (payload.pagination) setPagination(payload.pagination);
      if (payload.summary) setSummary(payload.summary);
    } catch (err: any) {
      setError(
        err?.message ||
          'Unable to load General Ledger records. Super Admin authorization is required.',
      );
      setTransactions([]);
    } finally {
      setIsLoading(false);
    }
  }, [page, search, bookingReference, transactionType, accountCode, dateFrom, dateTo]);

  useEffect(() => {
    fetchAccounts();
  }, [fetchAccounts]);

  useEffect(() => {
    fetchTransactions();
  }, [fetchTransactions]);

  const handleInspectTransaction = async (tx: LedgerTransactionItem) => {
    setSelectedTx(tx);
    setDetailLoading(true);
    try {
      const res: any = await apiClient.get(`/admin/ledger/transactions/${tx.id}`);
      const detail = res?.data || res;
      if (detail?.id) {
        setSelectedTx(detail);
      }
    } catch {
      // keep table row data already loaded
    } finally {
      setDetailLoading(false);
    }
  };

  const handleResetFilters = () => {
    setSearch('');
    setBookingReference('');
    setTransactionType('ALL');
    setAccountCode('');
    setDateFrom('');
    setDateTo('');
    setPage(1);
  };

  const formatTimestamp = (iso: string) => {
    if (!iso) return '-';
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return iso;
    return dt.toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">General Ledger</h1>
            <Badge variant="outline" className="text-[11px] bg-slate-100 text-slate-700 border-slate-300">
              <Lock className="w-3 h-3 mr-1" />
              Immutable · Read-Only
            </Badge>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Double-entry financial journal across provider deposits, B2B wallet allocations, booking reservations, settlements, and markup revenue.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowAccountsPanel((v) => !v)}
            className="text-xs"
          >
            <BookOpen className="w-3.5 h-3.5 mr-1.5" />
            {showAccountsPanel ? 'Hide Chart of Accounts' : `Chart of Accounts (${accounts.length})`}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              fetchAccounts();
              fetchTransactions();
            }}
            disabled={isLoading}
            className="text-xs"
          >
            <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${isLoading ? 'animate-spin' : ''}`} />
            Refresh Ledger
          </Button>
        </div>
      </div>

      {/* Immutability Policy Banner */}
      <div className="p-3.5 rounded-xl bg-slate-900 text-slate-200 text-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>
            Double-Entry Enforcement Active: Ledger transactions are strictly immutable and read-only. Financial corrections must be posted via reversal or adjustment transactions.
          </span>
        </div>
        <Badge variant={summary.isReconciled ? 'success' : 'danger'} className="shrink-0 w-fit">
          {summary.isReconciled
            ? 'Trial Balance Reconciled (₹0.00 Variance)'
            : `Imbalance Detected: ${formatCurrency(summary.netImbalance, 'INR')}`}
        </Badge>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
          <span>{error}</span>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        <Card className="p-5 bg-white shadow-sm border-l-4 border-l-slate-800">
          <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
            Journal Transactions
          </span>
          <div className="text-2xl font-extrabold text-slate-900 mt-1.5">
            {summary.totalTransactions.toLocaleString('en-IN')}
          </div>
          <p className="text-[11px] text-slate-400 mt-1">Matching active filters</p>
        </Card>

        <Card className="p-5 bg-white shadow-sm border-l-4 border-l-brand-700">
          <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
            Total Ledger Debits
          </span>
          <div className="text-2xl font-extrabold text-slate-900 font-mono mt-1.5">
            {formatCurrency(summary.totalDebits, 'INR')}
          </div>
          <p className="text-[11px] text-slate-400 mt-1">Cumulative posted debits</p>
        </Card>

        <Card className="p-5 bg-white shadow-sm border-l-4 border-l-emerald-600">
          <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
            Total Ledger Credits
          </span>
          <div className="text-2xl font-extrabold text-emerald-700 font-mono mt-1.5">
            {formatCurrency(summary.totalCredits, 'INR')}
          </div>
          <p className="text-[11px] text-slate-400 mt-1">Cumulative posted credits</p>
        </Card>

        <Card className="p-5 bg-white shadow-sm border-l-4 border-l-amber-500">
          <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
            Reconciliation Variance
          </span>
          <div
            className={`text-2xl font-extrabold font-mono mt-1.5 ${
              summary.isReconciled ? 'text-emerald-700' : 'text-rose-600'
            }`}
          >
            {formatCurrency(summary.netImbalance, 'INR')}
          </div>
          <p className="text-[11px] text-slate-400 mt-1">
            {summary.isReconciled ? 'Debits strictly equal Credits' : 'Audit attention required'}
          </p>
        </Card>
      </div>

      {/* Collapsible Chart of Accounts Summary */}
      {showAccountsPanel && (
        <Card className="shadow-sm">
          <CardHeader className="border-b border-slate-100 pb-3">
            <CardTitle className="text-sm font-bold text-slate-900 flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-brand-700" />
                Chart of Accounts — Click any account to filter transactions
              </span>
              {accountCode && (
                <Button
                  variant="outline"
                  size="sm"
                  className="text-xs h-7"
                  onClick={() => {
                    setAccountCode('');
                    setPage(1);
                  }}
                >
                  Clear Account Filter
                </Button>
              )}
            </CardTitle>
          </CardHeader>
          <CardContent className="p-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {accounts.map((acc) => {
                const isSelected = accountCode === acc.code;
                return (
                  <button
                    key={acc.id}
                    type="button"
                    onClick={() => {
                      setAccountCode(isSelected ? '' : acc.code);
                      setPage(1);
                    }}
                    className={`p-3.5 rounded-xl border text-left transition-all ${
                      isSelected
                        ? 'border-brand-700 bg-brand-50/70 shadow-xs'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-bold text-slate-700">
                        {acc.code}
                      </span>
                      <Badge variant="outline" className="text-[10px]">
                        {acc.type}
                      </Badge>
                    </div>
                    <div className="text-xs font-semibold text-slate-900 mt-1 truncate">
                      {acc.name}
                    </div>
                    <div className="flex items-center justify-between mt-2 pt-2 border-t border-slate-100 text-[11px]">
                      <span className="text-slate-500">{acc.entryCount} entries</span>
                      <span className="font-mono font-bold text-slate-900">
                        {formatCurrency(acc.netBalance, acc.currency)}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Filters & Transactions Table */}
      <Card className="shadow-sm">
        <CardHeader className="border-b border-slate-100 pb-4 space-y-4">
          <div className="flex items-center justify-between">
            <CardTitle className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Filter className="w-4 h-4 text-slate-500" />
              Search &amp; Filter Ledger Journal
            </CardTitle>
            <Button variant="outline" size="sm" onClick={handleResetFilters} className="text-xs h-8">
              Reset Filters
            </Button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 text-xs">
            <div className="relative lg:col-span-2">
              <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
              <input
                type="text"
                placeholder="Search transaction reference or description..."
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                className="w-full pl-8 pr-3 py-2 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
              />
            </div>

            <div>
              <input
                type="text"
                placeholder="Booking Ref (e.g. BK-...)"
                value={bookingReference}
                onChange={(e) => {
                  setBookingReference(e.target.value);
                  setPage(1);
                }}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
              />
            </div>

            <div>
              <select
                value={transactionType}
                onChange={(e) => {
                  setTransactionType(e.target.value);
                  setPage(1);
                }}
                className="w-full px-2.5 py-2 border border-slate-200 rounded-lg text-xs bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
              >
                {TRANSACTION_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <select
                value={accountCode}
                onChange={(e) => {
                  setAccountCode(e.target.value);
                  setPage(1);
                }}
                className="w-full px-2.5 py-2 border border-slate-200 rounded-lg text-xs bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
              >
                <option value="">All Ledger Accounts</option>
                {accounts.map((acc) => (
                  <option key={acc.code} value={acc.code}>
                    {acc.code} — {acc.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <input
                type="date"
                aria-label="Date From"
                value={dateFrom}
                onChange={(e) => {
                  setDateFrom(e.target.value);
                  setPage(1);
                }}
                className="w-full px-2 py-2 border border-slate-200 rounded-lg text-[11px] text-slate-700"
              />
              <input
                type="date"
                aria-label="Date To"
                value={dateTo}
                onChange={(e) => {
                  setDateTo(e.target.value);
                  setPage(1);
                }}
                className="w-full px-2 py-2 border border-slate-200 rounded-lg text-[11px] text-slate-700"
              />
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          <div className="w-full overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                <tr>
                  <th className="px-3 py-3">Ref &amp; Timestamp</th>
                  <th className="px-3 py-3">Type</th>
                  <th className="px-3 py-3">Description</th>
                  <th className="px-3 py-3">Booking</th>
                  <th className="px-3 py-3 text-right">Debit</th>
                  <th className="px-3 py-3 text-right">Credit</th>
                  <th className="px-3 py-3">Status</th>
                  <th className="px-3 py-3 text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {isLoading ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-10 text-center text-slate-400">
                      Loading immutable General Ledger transactions...
                    </td>
                  </tr>
                ) : transactions.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-10 text-center text-slate-400">
                      No ledger transactions match the selected filters.
                    </td>
                  </tr>
                ) : (
                  transactions.map((tx) => (
                    <tr key={tx.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="px-3 py-3 align-top">
                        <span className="font-mono font-bold text-slate-900 block break-all">
                          {tx.reference}
                        </span>
                        <span className="flex items-center gap-1 text-[10px] text-slate-500 mt-0.5">
                          <Calendar className="w-3 h-3 text-slate-400 shrink-0" />
                          {formatTimestamp(tx.postedAt)}
                        </span>
                        <span className="block text-[10px] text-slate-400">
                          {tx.entryCount} ledger lines
                        </span>
                      </td>
                      <td className="px-3 py-3 align-top">
                        <Badge variant="outline" className="text-[10px] font-bold">
                          {tx.transactionType}
                        </Badge>
                      </td>
                      <td className="px-3 py-3 align-top max-w-[220px]">
                        <p className="text-slate-800 line-clamp-2 break-words">{tx.description}</p>
                      </td>
                      <td className="px-3 py-3 align-top font-mono">
                        {tx.relatedBookingReference ? (
                          <span className="px-1.5 py-0.5 rounded bg-brand-50 text-brand-800 border border-brand-200 font-semibold inline-block break-all">
                            {tx.relatedBookingReference}
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="px-3 py-3 align-top whitespace-nowrap text-right font-mono font-semibold text-slate-900">
                        {formatCurrency(tx.debitTotal, tx.currency)}
                      </td>
                      <td className="px-3 py-3 align-top whitespace-nowrap text-right font-mono font-semibold text-emerald-700">
                        {formatCurrency(tx.creditTotal, tx.currency)}
                      </td>
                      <td className="px-3 py-3 align-top">
                        <Badge variant={tx.isBalanced ? 'success' : 'danger'} className="text-[10px]">
                          {tx.reconciliationStatus}
                        </Badge>
                      </td>
                      <td className="px-3 py-3 align-top text-right">
                        <Button
                          size="sm"
                          variant="outline"
                          className="text-xs h-7 px-2.5"
                          onClick={() => handleInspectTransaction(tx)}
                        >
                          <Eye className="w-3.5 h-3.5 mr-1" />
                          Inspect
                        </Button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          <div className="px-5 py-3.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
            <span>
              Page <strong>{pagination.page}</strong> of <strong>{pagination.totalPages}</strong> (
              {pagination.totalCount} total transactions)
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                className="h-8 text-xs"
                disabled={pagination.page <= 1 || isLoading}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                <ChevronLeft className="w-3.5 h-3.5 mr-1" />
                Previous
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="h-8 text-xs"
                disabled={pagination.page >= pagination.totalPages || isLoading}
                onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
              >
                Next
                <ChevronRight className="w-3.5 h-3.5 ml-1" />
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Transaction Detail Modal (Read-Only) */}
      {selectedTx && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-2xl overflow-hidden border border-slate-200">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50">
              <div className="flex flex-wrap items-center gap-2">
                <Layers className="w-5 h-5 text-brand-700" />
                <div>
                  <h3 className="font-bold text-slate-900 text-sm">
                    Ledger Journal Entry: {selectedTx.reference}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Posted {formatTimestamp(selectedTx.postedAt)} · Read-Only Audit Record
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedTx(null)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
                aria-label="Close transaction detail"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-5 max-h-[78vh] overflow-y-auto text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 bg-slate-50 rounded-xl border border-slate-200">
                <div>
                  <span className="text-slate-500 block">Transaction Type</span>
                  <span className="font-bold text-slate-900">{selectedTx.transactionType}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">Related Booking</span>
                  <span className="font-mono font-bold text-brand-800">
                    {selectedTx.relatedBookingReference || 'N/A'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Double-Entry Status</span>
                  <Badge variant={selectedTx.isBalanced ? 'success' : 'danger'} className="mt-0.5">
                    {selectedTx.reconciliationStatus}
                  </Badge>
                </div>
              </div>

              <div>
                <span className="font-bold text-slate-700 block mb-1">Journal Description</span>
                <p className="p-3 bg-slate-50 rounded-lg border border-slate-200 text-slate-800">
                  {selectedTx.description}
                </p>
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="font-bold text-slate-900 text-sm">
                    Double-Entry Ledger Lines ({selectedTx.entries.length})
                  </span>
                  {detailLoading && <span className="text-slate-400 text-[11px]">Refreshing...</span>}
                </div>

                <div className="border border-slate-200 rounded-xl overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-900 text-white text-[11px] uppercase">
                      <tr>
                        <th className="px-4 py-2.5">Account</th>
                        <th className="px-4 py-2.5">Type</th>
                        <th className="px-4 py-2.5 text-right">Debit</th>
                        <th className="px-4 py-2.5 text-right">Credit</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {selectedTx.entries.map((entry) => (
                        <tr key={entry.id}>
                          <td className="px-4 py-3">
                            <span className="font-mono font-bold text-slate-900 block">
                              {entry.accountCode}
                            </span>
                            <span className="text-slate-500 text-[11px]">{entry.accountName}</span>
                          </td>
                          <td className="px-4 py-3">
                            <Badge variant="outline" className="text-[10px]">
                              {entry.accountType}
                            </Badge>
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-semibold text-slate-900">
                            {entry.entryType === 'DEBIT'
                              ? formatCurrency(entry.amount, entry.currency)
                              : '—'}
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-semibold text-emerald-700">
                            {entry.entryType === 'CREDIT'
                              ? formatCurrency(entry.amount, entry.currency)
                              : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot className="bg-slate-50 border-t-2 border-slate-200 font-bold">
                      <tr>
                        <td colSpan={2} className="px-4 py-3 text-slate-800">
                          Reconciled Journal Totals
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-slate-900">
                          {formatCurrency(selectedTx.debitTotal, selectedTx.currency)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-emerald-700">
                          {formatCurrency(selectedTx.creditTotal, selectedTx.currency)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>

              <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 text-[11px] text-slate-500 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>
                  Immutable audit entry ID <span className="font-mono">{selectedTx.id}</span>. Direct balance modification is disabled by design.
                </span>
              </div>

              <div className="flex justify-end">
                <Button variant="outline" onClick={() => setSelectedTx(null)}>
                  Close
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
