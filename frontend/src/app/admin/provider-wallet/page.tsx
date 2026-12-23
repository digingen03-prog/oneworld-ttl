'use client';

import React, { useEffect, useState } from 'react';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import {
  Coins,
  CheckCircle2,
  XCircle,
  Clock,
  ShieldCheck,
  RefreshCw,
  AlertCircle,
  FileCheck2,
  Building,
} from 'lucide-react';
import { formatCurrency, formatDate, safeArray, unwrapData } from '@/lib/utils';
import { apiClient } from '@/lib/api-client';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';

export default function AdminProviderWalletPage() {
  const [wallet, setWallet] = useState<any>(null);
  const [topups, setTopups] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [rowActionId, setRowActionId] = useState<string | null>(null);
  const [tableFeedback, setTableFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [confirmModal, setConfirmModal] = useState<{
    kind: 'verify' | 'reject';
    topupId: string;
    amount: number;
    currency: string;
    bankReference: string;
  } | null>(null);

  // New Top-Up Form State
  const [amount, setAmount] = useState('');
  const [bankRef, setBankRef] = useState('');
  const [providerRef, setProviderRef] = useState('');
  const [notes, setNotes] = useState('');
  const [proofUrl, setProofUrl] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formFeedback, setFormFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Reconciliation State
  const [reportedBalance, setReportedBalance] = useState('');
  const [reconcileFeedback, setReconcileFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [isReconciling, setIsReconciling] = useState(false);

  const fetchWalletData = async () => {
    setIsLoading(true);
    try {
      const [walletData, topupsData]: [any, any] = await Promise.all([
        apiClient.get('/admin/provider-wallet'),
        apiClient.get('/admin/provider-wallet/topups'),
      ]);
      setWallet(unwrapData(walletData, null));
      setTopups(safeArray(topupsData));
    } catch (err: any) {
      console.error('Failed to load provider wallet data', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchWalletData();
  }, []);

  const handleRecordTopup = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormFeedback(null);
    const parsedAmount = parseFloat(amount);
    if (isNaN(parsedAmount) || parsedAmount <= 0) {
      setFormFeedback({ type: 'error', text: 'Please enter a valid deposit amount.' });
      return;
    }
    if (!bankRef.trim() || !providerRef.trim()) {
      setFormFeedback({ type: 'error', text: 'Both Bank UTR and Provider Reference are required.' });
      return;
    }

    setIsSubmitting(true);
    try {
      await apiClient.post('/admin/provider-wallet/topups', {
        amount: parsedAmount,
        currency: 'INR',
        bankReference: bankRef.trim(),
        providerReference: providerRef.trim(),
        notes: notes.trim() || undefined,
        proofFileUrl: proofUrl.trim() || undefined,
      });

      setFormFeedback({
        type: 'success',
        text: 'Provider deposit recorded successfully! Status is PENDING_VERIFICATION until approved.',
      });
      setAmount('');
      setBankRef('');
      setProviderRef('');
      setNotes('');
      setProofUrl('');
      await fetchWalletData();
    } catch (err: any) {
      setFormFeedback({
        type: 'error',
        text: err.message || 'Failed to record deposit. Please check input parameters.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfirmTopupAction = async (reason?: string) => {
    if (!confirmModal) return;
    setRowActionId(confirmModal.topupId);
    setTableFeedback(null);
    try {
      if (confirmModal.kind === 'verify') {
        await apiClient.post(`/admin/provider-wallet/topups/${confirmModal.topupId}/verify`, {});
        setTableFeedback({
          type: 'success',
          text: `Verified deposit ${confirmModal.bankReference} (${formatCurrency(confirmModal.amount, confirmModal.currency)}). Provider wallet and unallocated pool credited.`,
        });
      } else {
        await apiClient.post(`/admin/provider-wallet/topups/${confirmModal.topupId}/reject`, {
          reason: reason || 'Rejected by Super Admin',
        });
        setTableFeedback({
          type: 'success',
          text: `Rejected deposit ${confirmModal.bankReference}.`,
        });
      }
      setConfirmModal(null);
      await fetchWalletData();
      window.dispatchEvent(new Event('oneworld-wallet-updated'));
    } catch (err: any) {
      setTableFeedback({
        type: 'error',
        text: err?.message || (confirmModal.kind === 'verify' ? 'Verification failed.' : 'Rejection failed.'),
      });
    } finally {
      setRowActionId(null);
    }
  };

  const handleReconcile = async (e: React.FormEvent) => {
    e.preventDefault();
    setReconcileFeedback(null);
    const balanceNum = parseFloat(reportedBalance);
    if (isNaN(balanceNum)) {
      setReconcileFeedback({ type: 'error', text: 'Enter a valid reported balance.' });
      return;
    }

    setIsReconciling(true);
    try {
      const now = new Date();
      const firstDay = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
      const result: any = await apiClient.post('/admin/provider-wallet/reconcile', {
        reportedBalance: balanceNum,
        startDate: firstDay,
        endDate: now.toISOString(),
      });

      setReconcileFeedback({
        type: 'success',
        text: `Reconciliation logged! Discrepancy: ${formatCurrency(result.discrepancy || 0, 'INR')}`,
      });
      setReportedBalance('');
      await fetchWalletData();
    } catch (err: any) {
      setReconcileFeedback({
        type: 'error',
        text: err.message || 'Reconciliation failed',
      });
    } finally {
      setIsReconciling(false);
    }
  };

  const filteredTopups = topups.filter((item) => {
    if (statusFilter === 'ALL') return true;
    return item.status === statusFilter;
  });

  const pendingCount = topups.filter((t) => t.status === 'PENDING_VERIFICATION' || t.status === 'SUBMITTED').length;

  return (
    <div className="space-y-8">
      {/* Page Title & Refresh */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Central Provider Wallet</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Manage One World&apos;s central corporate provider deposit account, ledger top-ups, and bank reconciliations.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={fetchWalletData}
          disabled={isLoading}
          className="self-start sm:self-auto"
        >
          <RefreshCw className={`w-4 h-4 mr-1.5 ${isLoading ? 'animate-spin' : ''}`} />
          Refresh Ledger
        </Button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
        <Card className="p-6 bg-slate-900 text-white relative overflow-hidden shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
              Verified Provider Asset Balance
            </span>
            <Building className="w-5 h-5 text-brand-400" />
          </div>
          <div className="text-3xl font-extrabold mt-2 text-white">
            {formatCurrency(wallet?.verifiedBalance ?? wallet?.balance ?? 0, 'INR')}
          </div>
          <p className="text-xs text-slate-400 mt-2 flex items-center">
            <ShieldCheck className="w-3.5 h-3.5 mr-1 text-emerald-400" />
            Asset Account 1002-PROVIDER
          </p>
        </Card>

        <Card className="p-6 border-l-4 border-l-emerald-600 bg-white shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Unallocated Pool
            </span>
            <Coins className="w-5 h-5 text-emerald-600" />
          </div>
          <div className="text-3xl font-extrabold text-emerald-700 mt-2">
            {formatCurrency(wallet?.unallocatedBalance ?? wallet?.unallocatedPool ?? 0, 'INR')}
          </div>
          <p className="text-xs text-slate-400 mt-2">
            Available for B2B internal allocation
          </p>
        </Card>

        <Card className="p-6 bg-white shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Pending Verification
            </span>
            <Clock className="w-5 h-5 text-amber-500" />
          </div>
          <div className="text-3xl font-extrabold text-slate-900 mt-2">
            {pendingCount}
          </div>
          <p className="text-xs text-slate-400 mt-2">
            Requires Super Admin approval
          </p>
        </Card>

        <Card className="p-6 bg-white shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Total Deposits
            </span>
            <FileCheck2 className="w-5 h-5 text-slate-500" />
          </div>
          <div className="text-3xl font-extrabold text-slate-900 mt-2">
            {topups.length}
          </div>
          <p className="text-xs text-slate-400 mt-2">
            Historical bank transactions
          </p>
        </Card>
      </div>

      {/* Forms Section: Record Deposit & Reconcile */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Record Deposit Form */}
        <div className="lg:col-span-2">
          <Card className="shadow-sm">
            <CardHeader className="border-b border-slate-100 pb-4">
              <CardTitle className="text-base font-bold text-slate-900 flex items-center">
                <Coins className="w-4 h-4 mr-2 text-brand-600" />
                Record New Provider Bank Deposit
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-6">
              {formFeedback && (
                <div
                  className={`p-3.5 mb-6 rounded-lg text-sm flex items-start gap-2 ${
                    formFeedback.type === 'success'
                      ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                      : 'bg-rose-50 text-rose-800 border border-rose-200'
                  }`}
                >
                  {formFeedback.type === 'success' ? (
                    <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                  )}
                  <span>{formFeedback.text}</span>
                </div>
              )}

              <form onSubmit={handleRecordTopup} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-700 uppercase tracking-wider">
                      Deposit Amount (INR) <span className="text-rose-500">*</span>
                    </label>
                    <Input
                      type="number"
                      step="0.01"
                      min="1"
                      placeholder="e.g. 500000"
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                      required
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-700 uppercase tracking-wider">
                      Bank UTR / Transaction Ref <span className="text-rose-500">*</span>
                    </label>
                    <Input
                      type="text"
                      placeholder="e.g. HDFC1234567890"
                      value={bankRef}
                      onChange={(e) => setBankRef(e.target.value)}
                      required
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-700 uppercase tracking-wider">
                      Provider Reference <span className="text-rose-500">*</span>
                    </label>
                    <Input
                      type="text"
                      placeholder="e.g. PROV-DEP-998811"
                      value={providerRef}
                      onChange={(e) => setProviderRef(e.target.value)}
                      required
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-700 uppercase tracking-wider">
                      Proof Document URL (Optional)
                    </label>
                    <Input
                      type="url"
                      placeholder="https://..."
                      value={proofUrl}
                      onChange={(e) => setProofUrl(e.target.value)}
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700 uppercase tracking-wider">
                    Internal Notes / Audit Remarks
                  </label>
                  <Input
                    type="text"
                    placeholder="e.g. Monthly corporate advance top-up"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                  />
                </div>

                <div className="pt-2">
                  <Button type="submit" disabled={isSubmitting} className="w-full sm:w-auto">
                    {isSubmitting ? 'Recording Deposit...' : 'Record Deposit for Verification'}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>

        {/* Statement Reconciliation Card */}
        <div className="lg:col-span-1">
          <Card className="shadow-sm">
            <CardHeader className="border-b border-slate-100 pb-4">
              <CardTitle className="text-base font-bold text-slate-900 flex items-center">
                <ShieldCheck className="w-4 h-4 mr-2 text-slate-700" />
                Provider Balance Reconciliation
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-6">
              {reconcileFeedback && (
                <div
                  className={`p-3 mb-4 rounded-lg text-xs ${
                    reconcileFeedback.type === 'success'
                      ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                      : 'bg-rose-50 text-rose-800 border border-rose-200'
                  }`}
                >
                  {reconcileFeedback.text}
                </div>
              )}

              <p className="text-xs text-slate-500 mb-4 leading-relaxed">
                Compare the recorded ledger balance against the live provider portal statement to detect discrepancies or unlogged debits.
              </p>

              <form onSubmit={handleReconcile} className="space-y-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700 uppercase tracking-wider">
                    Reported Provider Portal Balance (INR)
                  </label>
                  <Input
                    type="number"
                    step="0.01"
                    placeholder="Enter current provider balance"
                    value={reportedBalance}
                    onChange={(e) => setReportedBalance(e.target.value)}
                    required
                  />
                </div>

                <Button
                  type="submit"
                  variant="outline"
                  disabled={isReconciling}
                  className="w-full text-slate-800"
                >
                  {isReconciling ? 'Reconciling...' : 'Run Balance Check'}
                </Button>
              </form>

              <div className="mt-6 pt-4 border-t border-slate-100 text-xs text-slate-400 space-y-1">
                <p>• Ledger: Account 1002-PROVIDER</p>
                <p>• Invariant: Verified Top-ups - Provider Debits</p>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Top-up Transactions Ledger Table */}
      <Card className="shadow-sm">
        <CardHeader className="border-b border-slate-100 pb-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <CardTitle className="text-base font-bold text-slate-900 flex items-center">
            <Coins className="w-4 h-4 mr-2 text-slate-700" />
            Provider Top-Up Ledger Entries
          </CardTitle>

          <div className="flex flex-wrap gap-2">
            {['ALL', 'PENDING_VERIFICATION', 'VERIFIED', 'REJECTED'].map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1 text-xs font-medium rounded-full whitespace-nowrap transition-colors ${
                  statusFilter === st
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {st.replace(/_/g, ' ')}
              </button>
            ))}
          </div>
        </CardHeader>

        {tableFeedback && (
          <div
            className={`mx-6 mt-4 p-3 rounded-lg border text-xs flex items-center gap-2 ${
              tableFeedback.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
          >
            {tableFeedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            )}
            <span>{tableFeedback.text}</span>
          </div>
        )}

        <CardContent className="p-0">
          <div className="w-full overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                <tr>
                  <th className="px-3.5 py-3">Date</th>
                  <th className="px-3.5 py-3">Amount</th>
                  <th className="px-3.5 py-3">Bank UTR</th>
                  <th className="px-3.5 py-3">Provider Ref</th>
                  <th className="px-3.5 py-3">Status</th>
                  <th className="px-3.5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {isLoading ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-slate-400 text-xs">
                      Loading top-up records...
                    </td>
                  </tr>
                ) : filteredTopups.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-slate-400 text-xs">
                      No provider top-ups found.
                    </td>
                  </tr>
                ) : (
                  filteredTopups.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="px-3.5 py-3 text-xs font-medium text-slate-600 whitespace-nowrap">
                        {formatDate(item.createdAt)}
                      </td>
                      <td className="px-3.5 py-3 text-xs font-bold text-slate-900 whitespace-nowrap">
                        {formatCurrency(item.amount, item.currency || 'INR')}
                      </td>
                      <td className="px-3.5 py-3 text-xs font-mono text-slate-600 break-all">
                        {item.bankReference}
                      </td>
                      <td className="px-3.5 py-3 text-xs font-mono text-slate-600 break-all">
                        {item.providerReference}
                      </td>
                      <td className="px-3.5 py-3">
                        <Badge
                          variant={
                            item.status === 'VERIFIED'
                              ? 'success'
                              : item.status === 'REJECTED'
                              ? 'danger'
                              : 'warning'
                          }
                        >
                          {item.status}
                        </Badge>
                      </td>
                      <td className="px-3.5 py-3 text-right">
                        {item.status === 'PENDING_VERIFICATION' || item.status === 'SUBMITTED' ? (
                          <div className="flex flex-wrap justify-end gap-1.5">
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={rowActionId !== null}
                              isLoading={rowActionId === item.id && confirmModal?.kind === 'verify'}
                              className="text-xs bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border-emerald-200 h-8"
                              onClick={() =>
                                setConfirmModal({
                                  kind: 'verify',
                                  topupId: item.id,
                                  amount: Number(item.amount || 0),
                                  currency: item.currency || 'INR',
                                  bankReference: item.bankReference,
                                })
                              }
                            >
                              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                              <span>Verify</span>
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={rowActionId !== null}
                              isLoading={rowActionId === item.id && confirmModal?.kind === 'reject'}
                              className="text-xs bg-rose-50 text-rose-700 hover:bg-rose-100 border-rose-200 h-8"
                              onClick={() =>
                                setConfirmModal({
                                  kind: 'reject',
                                  topupId: item.id,
                                  amount: Number(item.amount || 0),
                                  currency: item.currency || 'INR',
                                  bankReference: item.bankReference,
                                })
                              }
                            >
                              <XCircle className="w-3.5 h-3.5 shrink-0" />
                              <span>Reject</span>
                            </Button>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400 italic">
                            {item.status === 'VERIFIED' ? 'Verified in Ledger' : 'Archived'}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <ConfirmDialog
        open={Boolean(confirmModal)}
        title={
          confirmModal?.kind === 'verify'
            ? `Verify Provider Deposit (${formatCurrency(confirmModal.amount, confirmModal.currency)})?`
            : `Reject Provider Deposit (${confirmModal?.bankReference || ''})?`
        }
        description={
          confirmModal?.kind === 'verify'
            ? `This will atomically credit the Provider Asset balance and add ${formatCurrency(confirmModal.amount, confirmModal.currency)} to the Unallocated Pool.`
            : 'Provide a clear audit reason for rejecting this bank deposit record.'
        }
        confirmLabel={confirmModal?.kind === 'verify' ? 'Verify & Credit Ledger' : 'Reject Deposit'}
        variant={confirmModal?.kind === 'verify' ? 'primary' : 'destructive'}
        isLoading={Boolean(confirmModal && rowActionId === confirmModal.topupId)}
        inputLabel={confirmModal?.kind === 'reject' ? 'Rejection Reason' : undefined}
        inputPlaceholder="e.g. Bank UTR not matched on statement"
        inputRequired={confirmModal?.kind === 'reject'}
        onConfirm={handleConfirmTopupAction}
        onCancel={() => setConfirmModal(null)}
      />
    </div>
  );
}
