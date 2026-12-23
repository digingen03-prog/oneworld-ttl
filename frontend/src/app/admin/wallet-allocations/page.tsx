'use client';

import React, { useEffect, useState } from 'react';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import {
  Send,
  CheckCircle2,
  AlertCircle,
  Building2,
  Coins,
  History,
  RefreshCw,
  Wallet,
  ArrowUpRight,
  ShieldAlert,
} from 'lucide-react';
import { formatCurrency, formatDate, safeArray, unwrapData } from '@/lib/utils';
import { apiClient } from '@/lib/api-client';

export default function AdminWalletAllocationsPage() {
  const [unallocatedPool, setUnallocatedPool] = useState<number>(0);
  const [totalAllocatedCredit, setTotalAllocatedCredit] = useState<number>(0);
  const [businessAccounts, setBusinessAccounts] = useState<any[]>([]);
  const [businessWallets, setBusinessWallets] = useState<any[]>([]);
  const [allocations, setAllocations] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Form State
  const [selectedAccountId, setSelectedAccountId] = useState('');
  const [amount, setAmount] = useState('');
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const fetchData = async () => {
    setIsLoading(true);
    try {
      const [walletRes, accountsRes, businessWalletsRes, allocationsRes]: [any, any, any, any] = await Promise.all([
        apiClient.get('/admin/provider-wallet'),
        apiClient.get('/business-accounts'),
        apiClient.get('/admin/business-wallets'),
        apiClient.get('/admin/wallet-allocations'),
      ]);

      const providerWallet = unwrapData<any>(walletRes, null);
      const pool = Number(
        providerWallet?.unallocatedBalance ?? providerWallet?.unallocatedPool ?? 0,
      );
      setUnallocatedPool(Number.isFinite(pool) ? pool : 0);

      const accounts = safeArray(accountsRes);
      setBusinessAccounts(accounts);

      const bWallets = safeArray(businessWalletsRes);
      setBusinessWallets(bWallets);

      const totalDistributed = bWallets.reduce(
        (sum: number, w: any) =>
          sum +
          Number(w.availableBalance ?? w.balance ?? 0) +
          Number(w.reservedBalance ?? 0),
        0,
      );
      setTotalAllocatedCredit(Number.isFinite(totalDistributed) ? totalDistributed : 0);

      const allocList = safeArray(allocationsRes);
      setAllocations(allocList);
    } catch (err: any) {
      console.error('Failed to load wallet allocations data', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handleAllocate = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    const parsedAmount = parseFloat(amount);
    if (isNaN(parsedAmount) || parsedAmount <= 0) {
      setFeedback({ type: 'error', text: 'Enter a valid positive allocation amount.' });
      return;
    }

    if (!selectedAccountId) {
      setFeedback({ type: 'error', text: 'Please select a business account.' });
      return;
    }

    if (parsedAmount > unallocatedPool) {
      setFeedback({
        type: 'error',
        text: `Cannot allocate ${formatCurrency(parsedAmount, 'INR')}. Unallocated pool only has ${formatCurrency(unallocatedPool, 'INR')}. Please record and verify a provider top-up first.`,
      });
      return;
    }

    setIsSubmitting(true);
    try {
      await apiClient.post('/admin/wallet-allocations', {
        businessAccountId: selectedAccountId,
        amount: parsedAmount,
        currency: 'INR',
        reference: reference.trim() || `ALLOC-${Date.now()}`,
        notes: notes.trim() || undefined,
      });

      setFeedback({
        type: 'success',
        text: `Successfully allocated ${formatCurrency(parsedAmount, 'INR')} to the selected account! Ledger entries balanced.`,
      });
      setAmount('');
      setReference('');
      setNotes('');
      await fetchData();
      window.dispatchEvent(new Event('oneworld-wallet-updated'));
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err.message || 'Allocation failed.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const selectedAccount = businessAccounts.find((a) => a.id === selectedAccountId);

  return (
    <div className="space-y-8">
      {/* Title & Refresh */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">B2B Wallet Allocations</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Distribute internal flight booking credit from verified provider funding into Travel Agency and Corporate wallets.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={fetchData}
          disabled={isLoading}
          className="self-start sm:self-auto"
        >
          <RefreshCw className={`w-4 h-4 mr-1.5 ${isLoading ? 'animate-spin' : ''}`} />
          Refresh
        </Button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <Card className="p-6 border-l-4 border-l-emerald-600 bg-white shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Available Unallocated Pool
            </span>
            <Coins className="w-5 h-5 text-emerald-600" />
          </div>
          <div className="text-3xl font-extrabold text-emerald-700 mt-2">
            {formatCurrency(unallocatedPool, 'INR')}
          </div>
          <p className="text-xs text-slate-400 mt-2">
            From verified central provider deposits
          </p>
        </Card>

        <Card className="p-6 border-l-4 border-l-brand-600 bg-white shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Total Distributed Credit
            </span>
            <Wallet className="w-5 h-5 text-brand-600" />
          </div>
          <div className="text-3xl font-extrabold text-brand-800 mt-2">
            {formatCurrency(totalAllocatedCredit, 'INR')}
          </div>
          <p className="text-xs text-slate-400 mt-2">
            Circulating in {businessWallets.length} business wallets
          </p>
        </Card>

        <Card className="p-6 bg-white shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Total Allocations Executed
            </span>
            <History className="w-5 h-5 text-slate-500" />
          </div>
          <div className="text-3xl font-extrabold text-slate-900 mt-2">
            {allocations.length}
          </div>
          <p className="text-xs text-slate-400 mt-2">
            Double-entry transactions recorded
          </p>
        </Card>
      </div>

      {/* Allocation Execution Form */}
      <Card className="shadow-sm">
        <CardHeader className="border-b border-slate-100 pb-4">
          <CardTitle className="text-base font-bold text-slate-900 flex items-center">
            <Send className="w-4 h-4 mr-2 text-brand-600" />
            Allocate Credit to Business Account
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-6">
          {feedback && (
            <div
              className={`p-3.5 mb-6 rounded-lg text-sm flex items-start gap-2 ${
                feedback.type === 'success'
                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                  : 'bg-rose-50 text-rose-800 border border-rose-200'
              }`}
            >
              {feedback.type === 'success' ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
              )}
              <span>{feedback.text}</span>
            </div>
          )}

          <form onSubmit={handleAllocate} className="space-y-4 max-w-3xl">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700 uppercase tracking-wider">
                Select Target Business Account <span className="text-rose-500">*</span>
              </label>
              <select
                value={selectedAccountId}
                onChange={(e) => setSelectedAccountId(e.target.value)}
                required
                className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 text-slate-800"
              >
                <option value="">-- Choose Agency or Corporate Account --</option>
                {businessAccounts
                  .filter((a) => (a.type || a.accountType) !== 'INDIVIDUAL' && a.status === 'ACTIVE')
                  .map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name} ({acc.code || acc.accountCode || acc.type || acc.accountType}) — Current Balance:{' '}
                      {formatCurrency(acc.wallet?.availableBalance ?? acc.wallet?.balance ?? 0, 'INR')}
                    </option>
                  ))}
              </select>
              {selectedAccount && (
                <p className="text-xs text-slate-500 mt-1">
                  Type: <span className="font-semibold">{selectedAccount.type || selectedAccount.accountType}</span> | Markup:{' '}
                  <span className="font-semibold">{selectedAccount.markupPercentage}%</span> | Code:{' '}
                  <span className="font-mono">{selectedAccount.code || selectedAccount.accountCode || '—'}</span>
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700 uppercase tracking-wider">
                  Allocation Amount (INR) <span className="text-rose-500">*</span>
                </label>
                <Input
                  type="number"
                  step="0.01"
                  min="1"
                  placeholder="e.g. 50000"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  required
                />
                {parseFloat(amount) > unallocatedPool && (
                  <p className="text-xs text-rose-600 flex items-center gap-1 mt-1 font-medium">
                    <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                    Amount exceeds available pool ({formatCurrency(unallocatedPool, 'INR')})
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700 uppercase tracking-wider">
                  Transaction / Bank Ref <span className="text-rose-500">*</span>
                </label>
                <Input
                  type="text"
                  placeholder="e.g. ALLOC-HDFC-991"
                  value={reference}
                  onChange={(e) => setReference(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700 uppercase tracking-wider">
                Allocation Notes / Purpose
              </label>
              <Input
                type="text"
                placeholder="e.g. Credit top-up against bank RTGS confirmation"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>

            <div className="pt-2">
              <Button
                type="submit"
                isLoading={isSubmitting}
                disabled={
                  isSubmitting ||
                  !selectedAccountId ||
                  !amount ||
                  Number.isNaN(parseFloat(amount)) ||
                  parseFloat(amount) <= 0 ||
                  parseFloat(amount) > unallocatedPool
                }
                className="w-full sm:w-auto"
              >
                {isSubmitting ? 'Executing Allocation...' : 'Execute Internal Allocation'}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Active Business Wallets Table */}
      <Card className="shadow-sm">
        <CardHeader className="border-b border-slate-100 pb-4">
          <CardTitle className="text-base font-bold text-slate-900 flex items-center">
            <Building2 className="w-4 h-4 mr-2 text-slate-700" />
            Active Business Wallet Balances
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <div className="w-full overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                <tr>
                  <th className="px-3.5 py-3">Account Name</th>
                  <th className="px-3.5 py-3">Account Code</th>
                  <th className="px-3.5 py-3">Type</th>
                  <th className="px-3.5 py-3">Available Balance</th>
                  <th className="px-3.5 py-3">Reserved</th>
                  <th className="px-3.5 py-3">Total Balance</th>
                  <th className="px-3.5 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {isLoading ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-400 text-xs">
                      Loading business wallets...
                    </td>
                  </tr>
                ) : businessWallets.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-400 text-xs">
                      No active business wallets found.
                    </td>
                  </tr>
                ) : (
                  businessWallets.map((wallet) => {
                    const availableBal = Number(wallet.availableBalance ?? wallet.balance ?? 0);
                    const reservedBal = Number(wallet.reservedBalance ?? 0);
                    const totalBal = availableBal + reservedBal;
                    const accountCode =
                      wallet.businessAccount?.code || wallet.businessAccount?.accountCode || '—';
                    const accountType =
                      wallet.businessAccount?.type || wallet.businessAccount?.accountType || 'BUSINESS';
                    return (
                      <tr key={wallet.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="px-3.5 py-3 font-semibold text-slate-900">
                          {wallet.businessAccount?.name || 'Unknown'}
                        </td>
                        <td className="px-3.5 py-3 text-xs font-mono text-slate-600">
                          {accountCode}
                        </td>
                        <td className="px-3.5 py-3">
                          <Badge variant="outline">
                            {accountType === 'TRAVEL_AGENCY' ? 'TRAVEL AGENCY' : accountType}
                          </Badge>
                        </td>
                        <td className="px-3.5 py-3 text-xs font-bold text-emerald-600 whitespace-nowrap">
                          {formatCurrency(availableBal, wallet.currency || 'INR')}
                        </td>
                        <td className="px-3.5 py-3 text-xs font-medium text-amber-600 whitespace-nowrap">
                          {formatCurrency(reservedBal, wallet.currency || 'INR')}
                        </td>
                        <td className="px-3.5 py-3 text-xs font-bold text-slate-900 whitespace-nowrap">
                          {formatCurrency(totalBal, wallet.currency || 'INR')}
                        </td>
                        <td className="px-3.5 py-3">
                          <Badge variant={wallet.businessAccount?.status === 'ACTIVE' ? 'success' : 'danger'}>
                            {wallet.businessAccount?.status || 'ACTIVE'}
                          </Badge>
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

      {/* Allocation History Table */}
      <Card className="shadow-sm">
        <CardHeader className="border-b border-slate-100 pb-4">
          <CardTitle className="text-base font-bold text-slate-900 flex items-center">
            <History className="w-4 h-4 mr-2 text-slate-700" />
            Allocation Transaction Log
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <div className="w-full overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                <tr>
                  <th className="px-3.5 py-3">Date</th>
                  <th className="px-3.5 py-3">Target Account</th>
                  <th className="px-3.5 py-3">Amount</th>
                  <th className="px-3.5 py-3">Reference</th>
                  <th className="px-3.5 py-3">Notes</th>
                  <th className="px-3.5 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {isLoading ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-slate-400 text-xs">
                      Loading allocation logs...
                    </td>
                  </tr>
                ) : allocations.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-slate-400 text-xs">
                      No allocation transactions recorded yet.
                    </td>
                  </tr>
                ) : (
                  allocations.map((alloc) => (
                    <tr key={alloc.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="px-3.5 py-3 text-xs font-medium text-slate-600 whitespace-nowrap">
                        {formatDate(alloc.createdAt)}
                      </td>
                      <td className="px-3.5 py-3 font-semibold text-slate-900">
                        {alloc.businessWallet?.businessAccount?.name || 'Business Wallet'}
                      </td>
                      <td className="px-3.5 py-3 text-xs font-bold text-brand-700 whitespace-nowrap">
                        +{formatCurrency(alloc.amount, alloc.currency || 'INR')}
                      </td>
                      <td className="px-3.5 py-3 text-xs font-mono text-slate-600 break-all">
                        {alloc.reference}
                      </td>
                      <td className="px-3.5 py-3 text-xs text-slate-500 max-w-[240px] break-words">
                        {alloc.notes || 'Internal credit allocation'}
                      </td>
                      <td className="px-3.5 py-3">
                        <Badge variant="success">CONFIRMED</Badge>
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
