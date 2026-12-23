'use client';

import React, { useEffect, useState } from 'react';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { formatCurrency } from '@/lib/utils';
import { apiClient } from '@/lib/api-client';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import {
  Building2,
  Users,
  Plus,
  Search,
  CheckCircle2,
  XCircle,
  Coins,
  Percent,
  RefreshCw,
  AlertCircle,
  X,
  Edit2,
  Save,
} from 'lucide-react';

export default function BusinessAccountsAdminPage() {
  const [accounts, setAccounts] = useState<any[]>([]);
  const [filterType, setFilterType] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [accountTypeToCreate, setAccountTypeToCreate] = useState<'TRAVEL_AGENCY' | 'CORPORATE'>('TRAVEL_AGENCY');
  const [formLoading, setFormLoading] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [statusTarget, setStatusTarget] = useState<any | null>(null);
  const [statusActionId, setStatusActionId] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const typeParam = new URLSearchParams(window.location.search).get('type');
    if (typeParam === 'TRAVEL_AGENCY' || typeParam === 'CORPORATE') {
      setFilterType(typeParam);
    }
  }, []);

  // Edit Account State
  const [editingAccount, setEditingAccount] = useState<any | null>(null);
  const [editFormData, setEditFormData] = useState({
    name: '',
    legalName: '',
    contactPerson: '',
    contactEmail: '',
    contactPhone: '',
    address: '',
    city: '',
    state: '',
    country: 'India',
    postalCode: '',
    gstNumber: '',
    panNumber: '',
    markupPercentage: 3.5,
    status: 'ACTIVE',
    notes: '',
  });
  const [editLoading, setEditLoading] = useState(false);

  // Form State
  const [formData, setFormData] = useState({
    name: '',
    legalName: '',
    contactPerson: '',
    contactEmail: '',
    contactPhone: '',
    address: '',
    city: '',
    state: '',
    country: 'India',
    gstNumber: '',
    panNumber: '',
    defaultCurrency: 'INR',
    markupPercentage: 3.5,
    initialAllocation: 0,
    notes: '',
  });

  const fetchAccounts = async () => {
    setIsLoading(true);
    try {
      const data: any = await apiClient.get('/business-accounts');
      setAccounts(Array.isArray(data) ? data : data?.data || []);
    } catch (err: any) {
      console.error('Failed to load business accounts', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchAccounts();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormLoading(true);
    setFeedbackMsg(null);

    try {
      const endpoint =
        accountTypeToCreate === 'TRAVEL_AGENCY'
          ? '/business-accounts/travel-agency'
          : '/business-accounts/corporate';

      await apiClient.post(endpoint, {
        ...formData,
        markupPercentage: Number(formData.markupPercentage),
        initialAllocation: Number(formData.initialAllocation) || 0,
      });

      setFeedbackMsg({
        type: 'success',
        text: `Successfully created ${formData.name}! Assigned dedicated internal wallet and configured markup.`,
      });
      setShowModal(false);
      // Reset form
      setFormData({
        name: '',
        legalName: '',
        contactPerson: '',
        contactEmail: '',
        contactPhone: '',
        address: '',
        city: '',
        state: '',
        country: 'India',
        gstNumber: '',
        panNumber: '',
        defaultCurrency: 'INR',
        markupPercentage: 3.5,
        initialAllocation: 0,
        notes: '',
      });
      setModalError(null);
      fetchAccounts();
    } catch (err: any) {
      setModalError(err.message || 'Failed to create business account.');
    } finally {
      setFormLoading(false);
    }
  };

  const handleConfirmToggleStatus = async () => {
    if (!statusTarget) return;
    const isCurrentlyActive = statusTarget.status === 'ACTIVE';
    const action = isCurrentlyActive ? 'suspend' : 'activate';
    setStatusActionId(statusTarget.id);
    setFeedbackMsg(null);
    try {
      await apiClient.post(`/business-accounts/${statusTarget.id}/${action}`);
      setAccounts((prev) =>
        prev.map((a) =>
          a.id === statusTarget.id
            ? { ...a, status: isCurrentlyActive ? 'SUSPENDED' : 'ACTIVE' }
            : a,
        ),
      );
      setFeedbackMsg({
        type: 'success',
        text: `${statusTarget.name} has been ${isCurrentlyActive ? 'suspended' : 'activated'}.`,
      });
      setStatusTarget(null);
    } catch (err: any) {
      setFeedbackMsg({
        type: 'error',
        text: err.message || 'Failed to update account status.',
      });
    } finally {
      setStatusActionId(null);
    }
  };

  const handleOpenEdit = (account: any) => {
    setModalError(null);
    setEditingAccount(account);
    setEditFormData({
      name: account.name || '',
      legalName: account.legalName || '',
      contactPerson: account.contactPerson || '',
      contactEmail: account.contactEmail || '',
      contactPhone: account.contactPhone || '',
      address: account.address || '',
      city: account.city || '',
      state: account.state || '',
      country: account.country || 'India',
      postalCode: account.postalCode || '',
      gstNumber: account.gstNumber || '',
      panNumber: account.panNumber || '',
      markupPercentage: Number(account.markupPercentage ?? 3.5),
      status: account.status || 'ACTIVE',
      notes: account.notes || '',
    });
  };

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAccount) return;
    setEditLoading(true);
    setFeedbackMsg(null);

    try {
      await apiClient.patch(`/business-accounts/${editingAccount.id}`, {
        name: editFormData.name.trim(),
        legalName: editFormData.legalName.trim() || undefined,
        contactPerson: editFormData.contactPerson.trim() || undefined,
        contactEmail: editFormData.contactEmail.trim().toLowerCase() || undefined,
        contactPhone: editFormData.contactPhone.trim() || undefined,
        address: editFormData.address.trim() || undefined,
        city: editFormData.city.trim() || undefined,
        state: editFormData.state.trim() || undefined,
        country: editFormData.country.trim() || undefined,
        postalCode: editFormData.postalCode.trim() || undefined,
        gstNumber: editFormData.gstNumber.trim() || undefined,
        panNumber: editFormData.panNumber.trim() || undefined,
        markupPercentage: Number(editFormData.markupPercentage),
        status: editFormData.status,
        notes: editFormData.notes.trim() || undefined,
      });

      setFeedbackMsg({
        type: 'success',
        text: `Successfully updated account ${editFormData.name} (${editingAccount.code})! Profile and markup changes are active.`,
      });
      setEditingAccount(null);
      await fetchAccounts();
    } catch (err: any) {
      setFeedbackMsg({
        type: 'error',
        text: err.message || 'Failed to update business account.',
      });
    } finally {
      setEditLoading(false);
    }
  };

  const filteredAccounts = accounts.filter((a) => {
    if (filterType !== 'ALL' && a.type !== filterType) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return (
        a.name.toLowerCase().includes(q) ||
        a.code.toLowerCase().includes(q) ||
        a.contactEmail?.toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            B2B Business Accounts Management
          </h1>
          <p className="text-xs text-slate-500">
            Create travel agencies, corporate company accounts, configure markups, and monitor wallets.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            size="sm"
            onClick={() => {
              setModalError(null);
              setAccountTypeToCreate('TRAVEL_AGENCY');
              setShowModal(true);
            }}
            className="bg-brand-800 text-white hover:bg-brand-700 text-xs"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>Add Travel Agency</span>
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setModalError(null);
              setAccountTypeToCreate('CORPORATE');
              setShowModal(true);
            }}
            className="text-xs"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>Add Corporate Account</span>
          </Button>
        </div>
      </div>

      {feedbackMsg && (
        <div
          className={`p-4 rounded-xl border text-xs flex items-center justify-between ${
            feedbackMsg.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          <div className="flex items-center space-x-2">
            {feedbackMsg.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
            )}
            <span>{feedbackMsg.text}</span>
          </div>
          <button onClick={() => setFeedbackMsg(null)} className="text-slate-400 hover:text-slate-600">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Filter and Search Bar */}
      <Card>
        <CardContent className="p-4 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center space-x-2 w-full sm:w-auto">
            <div className="relative w-full sm:w-80">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
              <input
                type="text"
                placeholder="Search by name, code, or email..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-4 py-2 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-brand-700"
              />
            </div>
            <Button size="sm" variant="outline" onClick={fetchAccounts} isLoading={isLoading}>
              <RefreshCw className="w-3.5 h-3.5" />
            </Button>
          </div>

          <div className="flex items-center space-x-2 self-start sm:self-auto">
            <button
              onClick={() => setFilterType('ALL')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg ${
                filterType === 'ALL'
                  ? 'bg-brand-800 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              All ({accounts.length})
            </button>
            <button
              onClick={() => setFilterType('TRAVEL_AGENCY')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg ${
                filterType === 'TRAVEL_AGENCY'
                  ? 'bg-brand-800 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              Agencies
            </button>
            <button
              onClick={() => setFilterType('CORPORATE')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg ${
                filterType === 'CORPORATE'
                  ? 'bg-brand-800 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              Corporate
            </button>
          </div>
        </CardContent>
      </Card>

      {/* Accounts Table */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-bold text-slate-900">
            Configured Business Accounts ({filteredAccounts.length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="w-full overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500 font-semibold uppercase tracking-wider">
                <tr>
                  <th className="py-3 px-3">Account &amp; Code</th>
                  <th className="py-3 px-3">Type</th>
                  <th className="py-3 px-3">Contact</th>
                  <th className="py-3 px-3">Markup</th>
                  <th className="py-3 px-3">Available</th>
                  <th className="py-3 px-3">Reserved</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredAccounts.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-slate-400">
                      No business accounts found. Create your first travel agency or corporate company.
                    </td>
                  </tr>
                ) : (
                  filteredAccounts.map((account) => {
                    const available = Number(account.wallet?.availableBalance ?? 0);
                    const reserved = Number(account.wallet?.reservedBalance ?? 0);
                    const markup = Number(account.markupPercentage ?? 3.5);
                    const isActive = account.status === 'ACTIVE';

                    return (
                      <tr key={account.id} className="hover:bg-slate-50 transition-colors">
                        <td className="py-3 px-3 align-top">
                          <div className="font-bold text-slate-900">{account.name}</div>
                          <div className="text-[10px] text-slate-400 font-mono break-all">
                            {account.code} • {account.legalName || 'N/A'}
                          </div>
                        </td>
                        <td className="py-3 px-3 align-top">
                          <Badge
                            variant={
                              account.type === 'TRAVEL_AGENCY'
                                ? 'default'
                                : account.type === 'CORPORATE'
                                ? 'success'
                                : 'outline'
                            }
                            className="text-[10px]"
                          >
                            {account.type === 'TRAVEL_AGENCY' ? 'AGENCY' : account.type}
                          </Badge>
                        </td>
                        <td className="py-3 px-3 align-top">
                          <div className="text-slate-800 font-medium">
                            {account.contactPerson || 'Contact'}
                          </div>
                          <div className="text-[11px] text-slate-400 break-all">
                            {account.contactEmail}
                          </div>
                          <div className="text-[11px] text-slate-400">{account.contactPhone}</div>
                        </td>
                        <td className="py-3 px-3 align-top font-bold text-brand-900 whitespace-nowrap">
                          <span className="bg-brand-50 text-brand-800 px-2 py-0.5 rounded border border-brand-200">
                            {markup.toFixed(2)}%
                          </span>
                        </td>
                        <td className="py-3 px-3 align-top font-bold text-emerald-600 whitespace-nowrap">
                          {formatCurrency(available, account.defaultCurrency || 'INR')}
                        </td>
                        <td className="py-3 px-3 align-top text-slate-500 whitespace-nowrap">
                          {formatCurrency(reserved, account.defaultCurrency || 'INR')}
                        </td>
                        <td className="py-3 px-3 align-top">
                          <Badge variant={isActive ? 'success' : 'outline'} className="text-[10px]">
                            {account.status}
                          </Badge>
                        </td>
                        <td className="py-3 px-3 align-top text-right">
                          <div className="flex flex-wrap justify-end gap-1.5">
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={statusActionId === account.id}
                              onClick={() => handleOpenEdit(account)}
                              className="h-7 px-2.5 text-[11px] bg-brand-50 text-brand-700 hover:bg-brand-100 border-brand-200"
                            >
                              <Edit2 className="w-3 h-3 shrink-0" />
                              <span>Edit</span>
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              isLoading={statusActionId === account.id}
                              disabled={statusActionId !== null}
                              onClick={() => setStatusTarget(account)}
                              className={`h-7 px-2.5 text-[11px] ${
                                isActive
                                  ? 'bg-amber-50 text-amber-800 hover:bg-amber-100 border-amber-200'
                                  : 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100 border-emerald-200'
                              }`}
                            >
                              {isActive ? 'Suspend' : 'Activate'}
                            </Button>
                          </div>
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

      {/* Creation Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 sm:p-6 animate-in fade-in">
          <div className="bg-white rounded-2xl max-w-3xl lg:max-w-4xl w-full max-h-[90vh] overflow-y-auto p-6 sm:p-8 space-y-6 shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div>
                <h3 className="text-lg font-bold text-slate-900">
                  Create {accountTypeToCreate === 'TRAVEL_AGENCY' ? 'Travel Agency' : 'Corporate Company'} Account
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Provisions dedicated internal business wallet, configures customer markup tier, and grants secure platform access.
                </p>
              </div>
              <button
                onClick={() => setShowModal(false)}
                className="text-slate-400 hover:text-slate-600 p-1.5 rounded-lg hover:bg-slate-100 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {modalError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>{modalError}</span>
              </div>
            )}

            <form onSubmit={handleCreate} className="space-y-5 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Input
                  id="name"
                  label={accountTypeToCreate === 'TRAVEL_AGENCY' ? 'Agency Trade Name' : 'Corporate Company Name'}
                  placeholder={accountTypeToCreate === 'TRAVEL_AGENCY' ? 'Apex Travels' : 'Acme Global Technologies'}
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  required
                />
                <Input
                  id="legalName"
                  label="Registered Legal Entity Name"
                  placeholder={accountTypeToCreate === 'TRAVEL_AGENCY' ? 'Apex Tours & Travels Pvt Ltd' : 'Acme Global Technologies Limited'}
                  value={formData.legalName}
                  onChange={(e) => setFormData({ ...formData, legalName: e.target.value })}
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <Input
                  id="contactPerson"
                  label="Primary Contact Person"
                  placeholder="Rajesh Kumar"
                  value={formData.contactPerson}
                  onChange={(e) => setFormData({ ...formData, contactPerson: e.target.value })}
                  required
                />
                <Input
                  id="contactEmail"
                  type="email"
                  label="Official Email Address"
                  placeholder="admin@company.example"
                  value={formData.contactEmail}
                  onChange={(e) => setFormData({ ...formData, contactEmail: e.target.value })}
                  required
                />
                <Input
                  id="contactPhone"
                  label="Official Mobile Number"
                  placeholder="+91 9876543210"
                  value={formData.contactPhone}
                  onChange={(e) => setFormData({ ...formData, contactPhone: e.target.value })}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Input
                  id="address"
                  label="Registered Office Address"
                  placeholder="Building, Street, Landmark"
                  value={formData.address}
                  onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <Input
                  id="city"
                  label="City"
                  placeholder="Mumbai"
                  value={formData.city}
                  onChange={(e) => setFormData({ ...formData, city: e.target.value })}
                />
                <Input
                  id="state"
                  label="State"
                  placeholder="Maharashtra"
                  value={formData.state}
                  onChange={(e) => setFormData({ ...formData, state: e.target.value })}
                />
                <Input
                  id="country"
                  label="Country"
                  placeholder="India"
                  value={formData.country}
                  onChange={(e) => setFormData({ ...formData, country: e.target.value })}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Input
                  id="gstNumber"
                  label="GSTIN Identification Number"
                  placeholder="27AAAAA0000A1Z5"
                  value={formData.gstNumber}
                  onChange={(e) => setFormData({ ...formData, gstNumber: e.target.value })}
                />
                <Input
                  id="panNumber"
                  label="Permanent Account Number (PAN)"
                  placeholder="ABCDE1234F"
                  value={formData.panNumber}
                  onChange={(e) => setFormData({ ...formData, panNumber: e.target.value })}
                />
              </div>

              {/* Financial Settings: Markup & Optional Initial Allocation */}
              <div className="p-4 sm:p-5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="font-bold text-slate-800 flex items-center text-sm">
                  <Percent className="w-4 h-4 mr-2 text-brand-700" />
                  Financial Configuration & Internal Wallet Setup
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <Input
                    id="markupPercentage"
                    type="number"
                    step="0.01"
                    min="0"
                    label="Configured B2B Markup Percentage (%)"
                    placeholder="3.5"
                    value={formData.markupPercentage.toString()}
                    onChange={(e) => setFormData({ ...formData, markupPercentage: parseFloat(e.target.value) || 0 })}
                    required
                  />
                  <Input
                    id="initialAllocation"
                    type="number"
                    step="0.01"
                    min="0"
                    label="Initial Internal Wallet Allocation (₹, Optional)"
                    placeholder="0"
                    value={formData.initialAllocation.toString()}
                    onChange={(e) => setFormData({ ...formData, initialAllocation: parseFloat(e.target.value) || 0 })}
                  />
                </div>
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  Note: If an initial allocation is specified, funds will be atomically deducted from ONE WORLD's unallocated provider pool and credited to this account's business wallet liability.
                </p>
              </div>

              <div className="flex items-center justify-end space-x-3 pt-4 border-t border-slate-100">
                <Button type="button" variant="outline" onClick={() => setShowModal(false)}>
                  Cancel
                </Button>
                <Button type="submit" isLoading={formLoading} className="bg-brand-800 text-white px-5">
                  Create Account & Initialize Wallet
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Account Management Modal */}
      {editingAccount && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 sm:p-6 animate-in fade-in">
          <div className="bg-white rounded-2xl max-w-3xl lg:max-w-4xl w-full max-h-[90vh] overflow-y-auto p-6 sm:p-8 space-y-6 shadow-2xl border border-slate-200">
            {/* Modal Header */}
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <div className="flex items-center space-x-3">
                <div className="w-10 h-10 rounded-xl bg-brand-50 border border-brand-200 text-brand-800 flex items-center justify-center">
                  <Edit2 className="w-5 h-5 text-brand-700" />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-black text-lg text-slate-900 break-words">
                      Edit Account: {editingAccount.name}
                    </h3>
                    <Badge variant="outline" className="text-[10px] font-mono bg-slate-50">
                      {editingAccount.code}
                    </Badge>
                    <Badge
                      variant={
                        editingAccount.type === 'TRAVEL_AGENCY'
                          ? 'default'
                          : editingAccount.type === 'CORPORATE'
                          ? 'success'
                          : 'outline'
                      }
                      className="text-[10px]"
                    >
                      {editingAccount.type}
                    </Badge>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Modify business details, contact coordinates, commercial flight markup, and operational status.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setModalError(null);
                  setEditingAccount(null);
                }}
                className="text-slate-400 hover:text-slate-600 p-1.5 rounded-lg hover:bg-slate-100 transition-colors shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {modalError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>{modalError}</span>
              </div>
            )}

            {/* Form */}
            <form onSubmit={handleUpdate} className="space-y-6">
              {/* Account Status & Entity Profile */}
              <div className="p-4 sm:p-5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-bold text-slate-800 flex items-center text-sm">
                    <Building2 className="w-4 h-4 mr-2 text-brand-700" />
                    Account Status & Entity Profile
                  </div>
                  <div className="flex items-center space-x-2">
                    <label className="text-xs font-semibold text-slate-600">Account Status:</label>
                    <select
                      value={editFormData.status}
                      onChange={(e) => setEditFormData({ ...editFormData, status: e.target.value })}
                      className="text-xs border border-slate-300 rounded-lg px-2.5 py-1 bg-white font-bold text-slate-800 focus:outline-none focus:ring-1 focus:ring-brand-700"
                    >
                      <option value="ACTIVE">ACTIVE (Operational)</option>
                      <option value="SUSPENDED">SUSPENDED (Locked)</option>
                      <option value="CLOSED">CLOSED (Archived)</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                  <Input
                    id="edit_name"
                    label="Company / Agency Name"
                    placeholder="Skyline Travels Pvt Ltd"
                    value={editFormData.name}
                    onChange={(e) => setEditFormData({ ...editFormData, name: e.target.value })}
                    required
                  />
                  <Input
                    id="edit_legalName"
                    label="Registered Legal Entity Name"
                    placeholder="Skyline Travel Services India Pvt Ltd"
                    value={editFormData.legalName}
                    onChange={(e) => setEditFormData({ ...editFormData, legalName: e.target.value })}
                  />
                </div>
              </div>

              {/* Contact Information */}
              <div className="space-y-3">
                <div className="font-bold text-slate-800 flex items-center text-sm">
                  <Users className="w-4 h-4 mr-2 text-brand-700" />
                  Primary Contact Coordinates
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <Input
                    id="edit_contactPerson"
                    label="Primary Contact Person"
                    placeholder="Rajesh Kumar"
                    value={editFormData.contactPerson}
                    onChange={(e) => setEditFormData({ ...editFormData, contactPerson: e.target.value })}
                    required
                  />
                  <Input
                    id="edit_contactEmail"
                    type="email"
                    label="Primary Billing / Login Email"
                    placeholder="rajesh@agency.com"
                    value={editFormData.contactEmail}
                    onChange={(e) => setEditFormData({ ...editFormData, contactEmail: e.target.value })}
                    required
                  />
                  <Input
                    id="edit_contactPhone"
                    label="Contact Mobile / Phone"
                    placeholder="+91 9876543210"
                    value={editFormData.contactPhone}
                    onChange={(e) => setEditFormData({ ...editFormData, contactPhone: e.target.value })}
                    required
                  />
                </div>
              </div>

              {/* Address & Tax Information */}
              <div className="space-y-3">
                <div className="font-bold text-slate-800 text-sm">
                  Business Address & Statutory Tax Identification
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <Input
                    id="edit_address"
                    label="Registered Office Address"
                    placeholder="Suite 401, Tech Park"
                    value={editFormData.address}
                    onChange={(e) => setEditFormData({ ...editFormData, address: e.target.value })}
                  />
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <Input
                      id="edit_city"
                      label="City"
                      placeholder="Mumbai"
                      value={editFormData.city}
                      onChange={(e) => setEditFormData({ ...editFormData, city: e.target.value })}
                    />
                    <Input
                      id="edit_state"
                      label="State"
                      placeholder="Maharashtra"
                      value={editFormData.state}
                      onChange={(e) => setEditFormData({ ...editFormData, state: e.target.value })}
                    />
                    <Input
                      id="edit_postalCode"
                      label="PIN Code"
                      placeholder="400001"
                      value={editFormData.postalCode}
                      onChange={(e) => setEditFormData({ ...editFormData, postalCode: e.target.value })}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <Input
                    id="edit_gstNumber"
                    label="GST Identification Number (GSTIN)"
                    placeholder="27AAAAA0000A1Z5"
                    value={editFormData.gstNumber}
                    onChange={(e) => setEditFormData({ ...editFormData, gstNumber: e.target.value })}
                  />
                  <Input
                    id="edit_panNumber"
                    label="Permanent Account Number (PAN)"
                    placeholder="ABCDE1234F"
                    value={editFormData.panNumber}
                    onChange={(e) => setEditFormData({ ...editFormData, panNumber: e.target.value })}
                  />
                </div>
              </div>

              {/* Commercial Markup & Notes */}
              <div className="p-4 sm:p-5 rounded-xl bg-amber-50/50 border border-amber-200/80 space-y-3">
                <div className="font-bold text-slate-800 flex items-center text-sm">
                  <Percent className="w-4 h-4 mr-2 text-brand-700" />
                  Commercial Flight Pricing & Markup Configuration
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <Input
                    id="edit_markupPercentage"
                    type="number"
                    step="0.01"
                    min="0"
                    max="100"
                    label="Contracted B2B Markup Percentage (%)"
                    placeholder="3.5"
                    value={editFormData.markupPercentage.toString()}
                    onChange={(e) => setEditFormData({ ...editFormData, markupPercentage: parseFloat(e.target.value) || 0 })}
                    required
                  />
                  <Input
                    id="edit_notes"
                    label="Internal Account Notes / Contract Remarks"
                    placeholder="Corporate discount agreement v2"
                    value={editFormData.notes}
                    onChange={(e) => setEditFormData({ ...editFormData, notes: e.target.value })}
                  />
                </div>
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  Notice: Modifying this markup percentage takes effect immediately for all subsequent flight searches and new booking draft reservations created by this account.
                </p>
              </div>

              <div className="flex items-center justify-end space-x-3 pt-4 border-t border-slate-100">
                <Button type="button" variant="outline" onClick={() => setEditingAccount(null)}>
                  Cancel
                </Button>
                <Button type="submit" isLoading={editLoading} className="bg-brand-800 text-white px-6">
                  <Save className="w-4 h-4 mr-1.5" />
                  Save Changes
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(statusTarget)}
        title={
          statusTarget?.status === 'ACTIVE'
            ? `Suspend ${statusTarget?.name}?`
            : `Activate ${statusTarget?.name}?`
        }
        description={
          statusTarget?.status === 'ACTIVE'
            ? 'Suspending this account will immediately prevent its members from issuing new flight bookings using their wallet.'
            : 'Activating this account will restore wallet booking permissions for its members.'
        }
        confirmLabel={statusTarget?.status === 'ACTIVE' ? 'Suspend Account' : 'Activate Account'}
        variant={statusTarget?.status === 'ACTIVE' ? 'destructive' : 'primary'}
        isLoading={Boolean(statusTarget && statusActionId === statusTarget.id)}
        onConfirm={handleConfirmToggleStatus}
        onCancel={() => setStatusTarget(null)}
      />
    </div>
  );
}
