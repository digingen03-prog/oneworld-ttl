'use client';

import React, { useEffect, useState } from 'react';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import {
  Users,
  Search,
  Plus,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Building2,
  Mail,
  Phone,
  MapPin,
  Ticket,
  X,
  UserCheck,
  UserX,
} from 'lucide-react';
import { formatDate } from '@/lib/utils';
import { apiClient } from '@/lib/api-client';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';

export default function AdminCustomersPage() {
  const [customers, setCustomers] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState('ALL');

  // Create Modal State
  const [showModal, setShowModal] = useState(false);
  const [formLoading, setFormLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [toggleTarget, setToggleTarget] = useState<any | null>(null);
  const [toggleLoadingId, setToggleLoadingId] = useState<string | null>(null);

  const [formData, setFormData] = useState({
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    password: '',
    city: '',
    state: '',
    country: 'India',
  });

  const fetchCustomers = async () => {
    setIsLoading(true);
    try {
      const res: any = await apiClient.get('/admin/customers');
      const list = Array.isArray(res) ? res : (res?.data || []);
      setCustomers(Array.isArray(list) ? list : []);
    } catch (err: any) {
      console.error('Failed to load customers', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchCustomers();
  }, []);

  const handleConfirmToggleStatus = async () => {
    if (!toggleTarget) return;
    const action = toggleTarget.isActive ? 'suspend' : 'activate';
    setToggleLoadingId(toggleTarget.id);
    setFeedback(null);
    try {
      await apiClient.patch(`/admin/customers/${toggleTarget.id}/status`, {});
      await fetchCustomers();
      setFeedback({
        type: 'success',
        text: `${toggleTarget.name || toggleTarget.email} has been ${toggleTarget.isActive ? 'suspended' : 'activated'}.`,
      });
      setToggleTarget(null);
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err.message || `Failed to ${action} customer.`,
      });
    } finally {
      setToggleLoadingId(null);
    }
  };

  const handleCreateIndividual = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormLoading(true);
    setFeedback(null);
    setModalError(null);

    try {
      await apiClient.post('/business-accounts/individual', {
        firstName: formData.firstName.trim(),
        lastName: formData.lastName.trim(),
        email: formData.email.trim().toLowerCase(),
        phone: formData.phone.trim(),
        password: formData.password || undefined,
        city: formData.city.trim() || undefined,
        state: formData.state.trim() || undefined,
        country: formData.country.trim() || undefined,
      });

      setFeedback({ type: 'success', text: 'Individual customer account created successfully!' });
      setShowModal(false);
      setModalError(null);
      setFormData({
        firstName: '',
        lastName: '',
        email: '',
        phone: '',
        password: '',
        city: '',
        state: '',
        country: 'India',
      });
      await fetchCustomers();
    } catch (err: any) {
      setModalError(err.message || 'Failed to create customer account');
    } finally {
      setFormLoading(false);
    }
  };

  const filteredCustomers = customers.filter((c) => {
    const matchesFilter = filterType === 'ALL' || c.accountType === filterType;
    const q = searchQuery.toLowerCase();
    const matchesSearch =
      !searchQuery ||
      c.name?.toLowerCase().includes(q) ||
      c.email?.toLowerCase().includes(q) ||
      c.phone?.toLowerCase().includes(q) ||
      c.businessAccount?.name?.toLowerCase().includes(q) ||
      c.businessAccount?.code?.toLowerCase().includes(q) ||
      c.city?.toLowerCase().includes(q);
    return matchesFilter && matchesSearch;
  });

  const individualCount = customers.filter((c) => c.accountType === 'INDIVIDUAL').length;
  const agencyCount = customers.filter((c) => c.accountType === 'TRAVEL_AGENCY').length;
  const corporateCount = customers.filter((c) => c.accountType === 'CORPORATE').length;

  return (
    <div className="space-y-8">
      {/* Title & Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Customer Accounts Directory</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Super Admin directory of all registered traveler accounts, agency principals, and corporate delegates.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Button variant="outline" size="sm" onClick={fetchCustomers} disabled={isLoading}>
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
            <span>Create Individual Customer</span>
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

      {/* KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
        <Card className="p-6 bg-white shadow-sm">
          <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
            Total Customers
          </span>
          <div className="text-3xl font-extrabold text-slate-900 mt-2">{customers.length}</div>
          <p className="text-xs text-slate-400 mt-2">All registered platform users</p>
        </Card>

        <Card className="p-6 border-l-4 border-l-brand-600 bg-white shadow-sm">
          <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
            Individual Retail
          </span>
          <div className="text-3xl font-extrabold text-brand-800 mt-2">{individualCount}</div>
          <p className="text-xs text-slate-400 mt-2">Gateway checkout travelers</p>
        </Card>

        <Card className="p-6 border-l-4 border-l-emerald-600 bg-white shadow-sm">
          <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
            Travel Agency Principals
          </span>
          <div className="text-3xl font-extrabold text-emerald-700 mt-2">{agencyCount}</div>
          <p className="text-xs text-slate-400 mt-2">B2B agency wallet accounts</p>
        </Card>

        <Card className="p-6 border-l-4 border-l-purple-600 bg-white shadow-sm">
          <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
            Corporate Delegates
          </span>
          <div className="text-3xl font-extrabold text-purple-700 mt-2">{corporateCount}</div>
          <p className="text-xs text-slate-400 mt-2">Corporate wallet accounts</p>
        </Card>
      </div>

      {/* Table & Filter Bar */}
      <Card className="shadow-sm">
        <CardHeader className="border-b border-slate-100 pb-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 absolute left-3 top-3 text-slate-400" />
              <input
                type="text"
                placeholder="Search by name, email, phone, city, or business..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-4 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              {['ALL', 'INDIVIDUAL', 'TRAVEL_AGENCY', 'CORPORATE'].map((type) => (
                <button
                  key={type}
                  onClick={() => setFilterType(type)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${
                    filterType === type
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {type.replace('_', ' ')}
                </button>
              ))}
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          <div className="w-full overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                <tr>
                  <th className="px-3 py-3">Customer Name</th>
                  <th className="px-3 py-3">Account Type</th>
                  <th className="px-3 py-3">Linked Business</th>
                  <th className="px-3 py-3">Contact &amp; City</th>
                  <th className="px-3 py-3">Bookings</th>
                  <th className="px-3 py-3">Status</th>
                  <th className="px-3 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {isLoading ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-400 text-xs">
                      Loading customer records...
                    </td>
                  </tr>
                ) : filteredCustomers.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-400 text-xs">
                      No customer accounts found matching your query.
                    </td>
                  </tr>
                ) : (
                  filteredCustomers.map((cust) => (
                    <tr key={cust.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="px-3 py-3 align-top">
                        <span className="font-semibold text-slate-900 block">{cust.name}</span>
                        <span className="text-[11px] text-slate-500 font-mono flex items-center gap-1 mt-0.5 break-all">
                          <Mail className="w-3 h-3 text-slate-400 shrink-0" />
                          {cust.email}
                        </span>
                      </td>

                      <td className="px-3 py-3 align-top">
                        <Badge
                          variant={
                            cust.accountType === 'TRAVEL_AGENCY'
                              ? 'success'
                              : cust.accountType === 'CORPORATE'
                              ? 'secondary'
                              : 'outline'
                          }
                        >
                          {cust.accountType}
                        </Badge>
                      </td>

                      <td className="px-3 py-3 text-xs font-medium text-slate-700 align-top">
                        {cust.businessAccount ? (
                          <div>
                            <span className="font-semibold text-brand-900 flex items-center gap-1">
                              <Building2 className="w-3.5 h-3.5 text-brand-700 shrink-0" />
                              {cust.businessAccount.name}
                            </span>
                            <span className="font-mono text-slate-400 text-[11px]">
                              {cust.businessAccount.code}
                            </span>
                          </div>
                        ) : (
                          <span className="text-slate-500 italic">Individual</span>
                        )}
                      </td>

                      <td className="px-3 py-3 text-xs text-slate-600 align-top">
                        <div className="flex items-center gap-1">
                          <Phone className="w-3 h-3 text-slate-400 shrink-0" />
                          <span>{cust.phone || '—'}</span>
                        </div>
                        {cust.city && (
                          <div className="flex items-center gap-1 text-[11px] text-slate-400 mt-0.5">
                            <MapPin className="w-3 h-3 shrink-0" />
                            <span>
                              {cust.city}, {cust.country || 'India'}
                            </span>
                          </div>
                        )}
                      </td>

                      <td className="px-3 py-3 text-xs font-bold text-slate-900 align-top whitespace-nowrap">
                        <span className="flex items-center gap-1">
                          <Ticket className="w-3.5 h-3.5 text-slate-400" />
                          {cust.totalBookings}
                        </span>
                      </td>

                      <td className="px-3 py-3 align-top">
                        <Badge variant={cust.isActive ? 'success' : 'destructive'}>
                          {cust.isActive ? 'ACTIVE' : 'SUSPENDED'}
                        </Badge>
                      </td>

                      <td className="px-3 py-3 text-right align-top">
                        <Button
                          size="sm"
                          variant="outline"
                          isLoading={toggleLoadingId === cust.id}
                          disabled={toggleLoadingId !== null}
                          onClick={() => setToggleTarget(cust)}
                          className={`text-xs h-8 ${
                            cust.isActive
                              ? 'text-rose-600 border-rose-200 hover:bg-rose-50'
                              : 'text-emerald-700 border-emerald-200 hover:bg-emerald-50'
                          }`}
                        >
                          {cust.isActive ? (
                            <>
                              {toggleLoadingId !== cust.id && <UserX className="w-3.5 h-3.5 shrink-0" />}
                              <span>Suspend</span>
                            </>
                          ) : (
                            <>
                              {toggleLoadingId !== cust.id && <UserCheck className="w-3.5 h-3.5 shrink-0" />}
                              <span>Activate</span>
                            </>
                          )}
                        </Button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Create Individual Customer Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in">
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 sm:p-8 space-y-6 shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div>
                <h3 className="text-lg font-bold text-slate-900">Create Individual Customer Account</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Provisions a direct retail traveler account for consumer search and gateway payments.
                </p>
              </div>
              <button
                onClick={() => setShowModal(false)}
                className="text-slate-400 hover:text-slate-600 p-1.5 rounded-lg hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateIndividual} className="space-y-4 text-xs">
              {modalError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>{modalError}</span>
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Input
                  id="firstName"
                  label="First Name"
                  placeholder="e.g. John"
                  value={formData.firstName}
                  onChange={(e) => setFormData({ ...formData, firstName: e.target.value })}
                  required
                />
                <Input
                  id="lastName"
                  label="Last Name"
                  placeholder="e.g. Doe"
                  value={formData.lastName}
                  onChange={(e) => setFormData({ ...formData, lastName: e.target.value })}
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Input
                  id="email"
                  type="email"
                  label="Email Address"
                  placeholder="john.doe@example.com"
                  value={formData.email}
                  onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                  required
                />
                <Input
                  id="phone"
                  label="Mobile Number"
                  placeholder="+91 9876543210"
                  value={formData.phone}
                  onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Input
                  id="password"
                  type="password"
                  label="Temporary Account Password"
                  placeholder="At least 8 characters (or leave empty for default)"
                  value={formData.password}
                  onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <Input
                  id="city"
                  label="City"
                  placeholder="New Delhi"
                  value={formData.city}
                  onChange={(e) => setFormData({ ...formData, city: e.target.value })}
                />
                <Input
                  id="state"
                  label="State"
                  placeholder="Delhi"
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

              <div className="flex items-center justify-end space-x-3 pt-4 border-t border-slate-100">
                <Button type="button" variant="outline" onClick={() => setShowModal(false)}>
                  Cancel
                </Button>
                <Button type="submit" isLoading={formLoading} className="bg-brand-800 text-white">
                  Create Customer Account
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(toggleTarget)}
        title={
          toggleTarget?.isActive
            ? `Suspend ${toggleTarget?.name || toggleTarget?.email}?`
            : `Activate ${toggleTarget?.name || toggleTarget?.email}?`
        }
        description={
          toggleTarget?.isActive
            ? 'This user will not be able to sign in or book flights while suspended.'
            : 'This user will regain access to their account immediately.'
        }
        confirmLabel={toggleTarget?.isActive ? 'Suspend User' : 'Activate User'}
        variant={toggleTarget?.isActive ? 'destructive' : 'primary'}
        isLoading={Boolean(toggleTarget && toggleLoadingId === toggleTarget.id)}
        onConfirm={handleConfirmToggleStatus}
        onCancel={() => setToggleTarget(null)}
      />
    </div>
  );
}
