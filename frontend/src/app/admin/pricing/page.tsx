'use client';

import React, { useEffect, useState } from 'react';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import {
  Percent,
  Plus,
  Trash2,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  HelpCircle,
  Building2,
  Plane,
  X,
  Layers,
} from 'lucide-react';
import { formatCurrency, safeArray } from '@/lib/utils';
import { apiClient } from '@/lib/api-client';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';

export default function AdminPricingPage() {
  const [rules, setRules] = useState<any[]>([]);
  const [businessAccounts, setBusinessAccounts] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [formLoading, setFormLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [rowActionId, setRowActionId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);

  // Form state
  const [formData, setFormData] = useState({
    name: '',
    businessAccountId: '',
    markupType: 'PERCENTAGE',
    markupValue: 3.5,
    airlineCode: '',
    origin: '',
    destination: '',
    priority: 10,
    minMarkup: '',
    maxMarkup: '',
    isActive: true,
  });

  const fetchData = async () => {
    setIsLoading(true);
    try {
      const [rulesRes, accountsRes]: [any, any] = await Promise.all([
        apiClient.get('/admin/pricing-rules'),
        apiClient.get('/business-accounts'),
      ]);
      setRules(safeArray(rulesRes));
      setBusinessAccounts(safeArray(accountsRes));
    } catch (err: any) {
      console.error('Failed to load pricing rules', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handleCreateRule = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormLoading(true);
    setFeedback(null);

    try {
      const payload: any = {
        name: formData.name.trim(),
        markupType: formData.markupType,
        markupValue: Number(formData.markupValue),
        priority: Number(formData.priority) || 0,
        businessAccountId: formData.businessAccountId || null,
        airlineCode: formData.airlineCode.trim().toUpperCase() || null,
        origin: formData.origin.trim().toUpperCase() || null,
        destination: formData.destination.trim().toUpperCase() || null,
        minMarkup: formData.minMarkup ? Number(formData.minMarkup) : null,
        maxMarkup: formData.maxMarkup ? Number(formData.maxMarkup) : null,
        isActive: formData.isActive,
      };

      await apiClient.post('/admin/pricing-rules', payload);
      setFeedback({ type: 'success', text: 'Pricing rule created successfully!' });
      setShowModal(false);
      setFormData({
        name: '',
        businessAccountId: '',
        markupType: 'PERCENTAGE',
        markupValue: 3.5,
        airlineCode: '',
        origin: '',
        destination: '',
        priority: 10,
        minMarkup: '',
        maxMarkup: '',
        isActive: true,
      });
      setModalError(null);
      await fetchData();
    } catch (err: any) {
      setModalError(err.message || 'Failed to create rule');
    } finally {
      setFormLoading(false);
    }
  };

  const handleConfirmDeleteRule = async () => {
    if (!deleteTarget) return;
    setRowActionId(deleteTarget.id);
    setFeedback(null);
    try {
      await apiClient.delete(`/admin/pricing-rules/${deleteTarget.id}`);
      await fetchData();
      setFeedback({ type: 'success', text: `Deleted pricing rule "${deleteTarget.name}".` });
      setDeleteTarget(null);
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message || 'Failed to delete rule.' });
    } finally {
      setRowActionId(null);
    }
  };

  const handleToggleActive = async (ruleId: string, currentStatus: boolean) => {
    setRowActionId(ruleId);
    setFeedback(null);
    try {
      await apiClient.patch(`/admin/pricing-rules/${ruleId}`, { isActive: !currentStatus });
      await fetchData();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message || 'Failed to update rule status.' });
    } finally {
      setRowActionId(null);
    }
  };

  return (
    <div className="space-y-8">
      {/* Title & Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Pricing & Markup Rules Engine</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Configure dynamic flight markups across accounts, airlines, and specific routes with hierarchical resolution.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Button variant="outline" size="sm" onClick={fetchData} disabled={isLoading}>
            <RefreshCw className={`w-4 h-4 shrink-0 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </Button>
          <Button
            size="sm"
            onClick={() => {
              setModalError(null);
              setShowModal(true);
            }}
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>Create Pricing Rule</span>
          </Button>
        </div>
      </div>

      {feedback && (
        <div
          className={`p-4 rounded-xl text-sm flex items-center justify-between ${
            feedback.type === 'success'
              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
              : 'bg-rose-50 text-rose-800 border border-rose-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="w-5 h-5 text-rose-600 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
          <button onClick={() => setFeedback(null)} className="text-slate-400 hover:text-slate-600">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 4-Tier Hierarchy Documentation Card */}
      <Card className="bg-slate-900 text-slate-200 shadow-sm border-0">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-bold text-white flex items-center">
            <Layers className="w-4 h-4 mr-2 text-brand-400" />
            Four-Tier Pricing Evaluation Architecture
          </CardTitle>
        </CardHeader>
        <CardContent className="text-xs space-y-2">
          <p className="text-slate-300">
            During flight search and ticket quoting, One World calculates passenger selling prices strictly in this priority:
          </p>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3 pt-2">
            <div className="p-3 bg-slate-800/80 rounded-lg border border-slate-700">
              <span className="font-bold text-emerald-400 block mb-1">Tier 1: Account + Route</span>
              <p className="text-slate-400 text-[11px]">Exact business account matched on origin & destination airport codes.</p>
            </div>
            <div className="p-3 bg-slate-800/80 rounded-lg border border-slate-700">
              <span className="font-bold text-brand-400 block mb-1">Tier 2: Account + Airline</span>
              <p className="text-slate-400 text-[11px]">Specific carrier code (e.g. 6E, AI) matched for the target business account.</p>
            </div>
            <div className="p-3 bg-slate-800/80 rounded-lg border border-slate-700">
              <span className="font-bold text-amber-400 block mb-1">Tier 3: Account Default</span>
              <p className="text-slate-400 text-[11px]">The business account's customized default base markup percentage.</p>
            </div>
            <div className="p-3 bg-slate-800/80 rounded-lg border border-slate-700">
              <span className="font-bold text-purple-400 block mb-1">Tier 4: Platform Fallback</span>
              <p className="text-slate-400 text-[11px]">System-wide platform default markup (3.50%) applied to all public bookings.</p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Pricing Rules Table */}
      <Card className="shadow-sm">
        <CardHeader className="border-b border-slate-100 pb-4">
          <CardTitle className="text-base font-bold text-slate-900 flex items-center">
            <Percent className="w-4 h-4 mr-2 text-slate-700" />
            Configured Markup Rules ({rules.length})
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                <tr>
                  <th className="px-6 py-3">Rule Name</th>
                  <th className="px-6 py-3">Target Scope</th>
                  <th className="px-6 py-3">Airline / Route</th>
                  <th className="px-6 py-3">Markup</th>
                  <th className="px-6 py-3">Priority</th>
                  <th className="px-6 py-3">Status</th>
                  <th className="px-6 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {isLoading ? (
                  <tr>
                    <td colSpan={7} className="px-6 py-8 text-center text-slate-400 text-xs">
                      Loading pricing rules...
                    </td>
                  </tr>
                ) : rules.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-6 py-8 text-center text-slate-400 text-xs">
                      No custom pricing rules found. Default 3.50% applies platform-wide.
                    </td>
                  </tr>
                ) : (
                  rules.map((rule) => {
                    const acc = businessAccounts.find((a) => a.id === rule.businessAccountId);
                    return (
                      <tr key={rule.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="px-6 py-4 font-semibold text-slate-900">
                          {rule.name}
                        </td>
                        <td className="px-6 py-4 text-xs font-medium text-slate-600">
                          {acc ? (
                            <span className="flex items-center gap-1.5 text-brand-700">
                              <Building2 className="w-3.5 h-3.5 shrink-0" />
                              {acc.name} ({acc.code || acc.type})
                            </span>
                          ) : (
                            <span className="text-slate-500 italic">Global / All Accounts</span>
                          )}
                        </td>
                        <td className="px-6 py-4 text-xs font-mono text-slate-700">
                          {rule.airlineCode && (
                            <Badge variant="outline" className="mr-1.5 font-bold">
                              {rule.airlineCode}
                            </Badge>
                          )}
                          {rule.origin && rule.destination ? (
                            <span>{rule.origin} → {rule.destination}</span>
                          ) : rule.origin ? (
                            <span>From {rule.origin}</span>
                          ) : (
                            <span className="text-slate-400">Any Route</span>
                          )}
                        </td>
                        <td className="px-6 py-4 text-sm font-bold text-emerald-600 whitespace-nowrap">
                          {rule.markupType === 'PERCENTAGE'
                            ? `+${rule.markupValue}%`
                            : `+${formatCurrency(rule.markupValue, 'INR')}`}
                          {rule.minMarkup ? ` (Min ${rule.minMarkup})` : ''}
                        </td>
                        <td className="px-6 py-4 text-xs font-semibold text-slate-700">
                          P{rule.priority}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap">
                          <button
                            type="button"
                            disabled={rowActionId === rule.id}
                            onClick={() => handleToggleActive(rule.id, rule.isActive)}
                            className="cursor-pointer disabled:opacity-50"
                          >
                            <Badge variant={rule.isActive ? 'success' : 'secondary'}>
                              {rule.isActive ? 'ACTIVE' : 'DISABLED'}
                            </Badge>
                          </button>
                        </td>
                        <td className="px-6 py-4 text-right whitespace-nowrap">
                          <Button
                            size="sm"
                            variant="outline"
                            isLoading={rowActionId === rule.id && deleteTarget?.id === rule.id}
                            disabled={rowActionId !== null}
                            className="text-xs text-rose-600 hover:bg-rose-50 border-rose-200 h-8"
                            onClick={() => setDeleteTarget({ id: rule.id, name: rule.name })}
                          >
                            <Trash2 className="w-3.5 h-3.5 shrink-0" />
                            <span>Delete</span>
                          </Button>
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

      {/* Create Rule Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden border border-slate-200">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50 shrink-0">
              <div className="flex items-center space-x-2">
                <Percent className="w-5 h-5 text-brand-600" />
                <h3 className="font-bold text-slate-900">Create Pricing &amp; Markup Rule</h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setModalError(null);
                  setShowModal(false);
                }}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateRule} className="p-6 space-y-4 overflow-y-auto">
              {modalError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>{modalError}</span>
                </div>
              )}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700 uppercase tracking-wider">
                  Rule Name <span className="text-rose-500">*</span>
                </label>
                <Input
                  placeholder="e.g. Indigo Metro Routes Markup"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700 uppercase tracking-wider">
                  Target Business Account (Optional)
                </label>
                <select
                  value={formData.businessAccountId}
                  onChange={(e) => setFormData({ ...formData, businessAccountId: e.target.value })}
                  className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 text-slate-800"
                >
                  <option value="">-- Apply to All Accounts (Global) --</option>
                  {businessAccounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name} ({acc.code || acc.type})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700 uppercase tracking-wider">
                    Airline Code (2-3 chars)
                  </label>
                  <Input
                    placeholder="e.g. 6E or AI"
                    maxLength={3}
                    value={formData.airlineCode}
                    onChange={(e) => setFormData({ ...formData, airlineCode: e.target.value })}
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700 uppercase tracking-wider">
                    Origin Airport (IATA)
                  </label>
                  <Input
                    placeholder="e.g. DEL"
                    maxLength={3}
                    value={formData.origin}
                    onChange={(e) => setFormData({ ...formData, origin: e.target.value })}
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700 uppercase tracking-wider">
                    Destination Airport (IATA)
                  </label>
                  <Input
                    placeholder="e.g. BOM"
                    maxLength={3}
                    value={formData.destination}
                    onChange={(e) => setFormData({ ...formData, destination: e.target.value })}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700 uppercase tracking-wider">
                    Markup Type
                  </label>
                  <select
                    value={formData.markupType}
                    onChange={(e) => setFormData({ ...formData, markupType: e.target.value })}
                    className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-lg text-sm text-slate-800"
                  >
                    <option value="PERCENTAGE">PERCENTAGE (%)</option>
                    <option value="FIXED">FIXED AMOUNT (INR)</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700 uppercase tracking-wider">
                    Markup Value <span className="text-rose-500">*</span>
                  </label>
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="e.g. 4.5"
                    value={formData.markupValue}
                    onChange={(e) => setFormData({ ...formData, markupValue: parseFloat(e.target.value) || 0 })}
                    required
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700 uppercase tracking-wider">
                    Priority Score
                  </label>
                  <Input
                    type="number"
                    min="0"
                    placeholder="e.g. 10"
                    value={formData.priority}
                    onChange={(e) => setFormData({ ...formData, priority: parseInt(e.target.value) || 0 })}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700 uppercase tracking-wider">
                    Min Markup Cap (INR, Optional)
                  </label>
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="e.g. 150"
                    value={formData.minMarkup}
                    onChange={(e) => setFormData({ ...formData, minMarkup: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700 uppercase tracking-wider">
                    Max Markup Cap (INR, Optional)
                  </label>
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="e.g. 2500"
                    value={formData.maxMarkup}
                    onChange={(e) => setFormData({ ...formData, maxMarkup: e.target.value })}
                  />
                </div>
              </div>

              <div className="pt-4 border-t border-slate-100 flex flex-wrap justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setShowModal(false)}>
                  Cancel
                </Button>
                <Button type="submit" isLoading={formLoading}>
                  {formLoading ? 'Saving...' : 'Save Pricing Rule'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Delete Pricing Rule "${deleteTarget?.name || ''}"?`}
        description="Deleting this rule will immediately stop applying it to subsequent flight searches."
        confirmLabel="Delete Rule"
        variant="destructive"
        isLoading={Boolean(deleteTarget && rowActionId === deleteTarget.id)}
        onConfirm={handleConfirmDeleteRule}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
