'use client';

import React, { useState, useEffect, useMemo, useCallback, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { ShieldAlert, Percent, Search } from 'lucide-react';
import { apiClient } from '@/lib/api-client';
import { FlightSearchForm } from '@/features/flights/flight-search-form';
import { formatCurrency, safeArray, unwrapData } from '@/lib/utils';

interface BusinessAccount {
  id: string;
  name: string;
  code: string;
  type: string;
  status: string;
  markupPercentage: number;
  wallet?: {
    availableBalance?: number | string;
    balance?: number | string;
    reservedBalance?: number | string;
  };
}

function AdminFlightSearchContent() {
  const searchParams = useSearchParams();
  const paramAccountId = searchParams.get('businessAccountId') || '';

  type AccountContextType = 'ADMIN_DIRECT' | 'CUSTOMER' | 'TRAVEL_AGENCY' | 'CORPORATE';
  const [businessAccounts, setBusinessAccounts] = useState<BusinessAccount[]>([]);
  const [accountContextType, setAccountContextType] = useState<AccountContextType>('ADMIN_DIRECT');
  const [selectedAccountId, setSelectedAccountId] = useState<string>(paramAccountId);
  const [customerDefaultMarkup, setCustomerDefaultMarkup] = useState<number | null>(null);
  const [providerWallet, setProviderWallet] = useState<any>(null);

  const fetchAdminData = useCallback(async () => {
    try {
      const [accRes, walletRes, settingsRes]: [any, any, any] = await Promise.all([
        apiClient.get('/business-accounts').catch(() => []),
        apiClient.get('/admin/provider-wallet').catch(() => null),
        apiClient.get('/admin/platform-settings').catch(() => null),
      ]);
      const accountsList = safeArray<BusinessAccount>(accRes);
      setBusinessAccounts(accountsList);
      if (walletRes) setProviderWallet(unwrapData(walletRes, null));
      const settingsData = unwrapData<any>(settingsRes, null);
      const parsedCustomerMarkup =
        settingsData?.pricing?.defaultCustomerMarkupPercent ??
        settingsData?.defaultMarkupPercent;
      if (parsedCustomerMarkup !== undefined && Number.isFinite(Number(parsedCustomerMarkup))) {
        setCustomerDefaultMarkup(Number(parsedCustomerMarkup));
      }
      if (paramAccountId) {
        const matched = accountsList.find((a) => a.id === paramAccountId);
        if (matched?.type === 'TRAVEL_AGENCY' || matched?.type === 'CORPORATE') {
          setAccountContextType(matched.type);
          setSelectedAccountId(matched.id);
        }
      }
    } catch (err) {
      console.error('Super Admin flight page setup error', err);
    }
  }, [paramAccountId]);

  useEffect(() => {
    fetchAdminData();
    const handleWalletRefresh = () => {
      fetchAdminData();
    };
    window.addEventListener('oneworld-wallet-updated', handleWalletRefresh);
    return () => {
      window.removeEventListener('oneworld-wallet-updated', handleWalletRefresh);
    };
  }, [fetchAdminData]);

  const filteredBusinessAccounts = useMemo(() => {
    if (accountContextType !== 'TRAVEL_AGENCY' && accountContextType !== 'CORPORATE') {
      return [];
    }
    return businessAccounts.filter((a) => a.type === accountContextType);
  }, [businessAccounts, accountContextType]);

  const handleAccountContextTypeChange = (nextType: AccountContextType) => {
    setAccountContextType(nextType);
    if (nextType === 'TRAVEL_AGENCY' || nextType === 'CORPORATE') {
      const matching = businessAccounts.filter((a) => a.type === nextType);
      setSelectedAccountId(matching[0]?.id || '');
    } else {
      setSelectedAccountId('');
    }
  };

  const currentAccount = useMemo(() => {
    if (accountContextType !== 'TRAVEL_AGENCY' && accountContextType !== 'CORPORATE') {
      return undefined;
    }
    return filteredBusinessAccounts.find((a) => a.id === selectedAccountId);
  }, [accountContextType, filteredBusinessAccounts, selectedAccountId]);

  const tboBalance = Number(providerWallet?.verifiedBalance ?? providerWallet?.balance ?? 0);
  const providerPoolBalance = Number(providerWallet?.unallocatedBalance ?? tboBalance);

  return (
    <div className="space-y-6">
      {/* Super Admin Top Banner & Financial Context */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 text-white shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div>
            <div className="flex items-center space-x-2">
              <span className="px-2.5 py-1 rounded-md text-[11px] font-bold tracking-wider uppercase bg-emerald-500 text-slate-950 flex items-center">
                <ShieldAlert className="w-3.5 h-3.5 mr-1" />
                Super Admin Engine
              </span>
              <span className="text-xs text-slate-400">Direct GDS Terminal</span>
            </div>
            <h1 className="text-2xl font-black text-white mt-2 tracking-tight">
              Flight Search &amp; Financial Pricing Terminal
            </h1>
            <p className="text-xs text-slate-300 mt-1">
              Search real-time availability, preview account-specific selling prices, and issue authorized bookings on behalf of accounts.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="bg-slate-800/80 border border-slate-700/80 rounded-xl p-3 text-right min-w-0 sm:min-w-[160px]">
              <div className="text-[10px] text-slate-400 uppercase font-semibold">Provider Wallet</div>
              <div className="text-base font-bold text-emerald-400 font-mono">{formatCurrency(providerPoolBalance)}</div>
              <div className="text-[10px] text-slate-400">Escrow: {formatCurrency(tboBalance)}</div>
            </div>

            {currentAccount && (
              <div className="bg-slate-800/80 border border-slate-700/80 rounded-xl p-3 text-right min-w-0 sm:min-w-[160px]">
                <div className="text-[10px] text-slate-400 uppercase font-semibold">
                  {currentAccount.type} Wallet
                </div>
                <div className="text-base font-bold text-cyan-400 font-mono">
                  {formatCurrency(currentAccount.wallet?.availableBalance ?? currentAccount.wallet?.balance ?? 0)}
                </div>
                <div className="text-[10px] text-slate-400 font-mono">{currentAccount.code}</div>
              </div>
            )}
          </div>
        </div>

        {/* Account Selection Context Bar */}
        <div className="mt-6 pt-4 border-t border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-xs font-bold text-slate-300 shrink-0">Account Context:</span>
            <select
              aria-label="Account Type"
              value={accountContextType}
              onChange={(e) => handleAccountContextTypeChange(e.target.value as AccountContextType)}
              className="bg-slate-800 border border-slate-700 text-white rounded-xl px-3 py-1.5 text-xs focus:ring-2 focus:ring-brand-500 font-medium"
            >
              <option value="ADMIN_DIRECT">Admin Direct (0% Markup)</option>
              <option value="CUSTOMER">Customer (Individual)</option>
              <option value="TRAVEL_AGENCY">Travel Agency</option>
              <option value="CORPORATE">Corporate</option>
            </select>

            {(accountContextType === 'TRAVEL_AGENCY' || accountContextType === 'CORPORATE') && (
              <select
                aria-label="Select Business Account"
                value={selectedAccountId}
                onChange={(e) => setSelectedAccountId(e.target.value)}
                className="bg-slate-800 border border-slate-700 text-white rounded-xl px-3 py-1.5 text-xs focus:ring-2 focus:ring-brand-500 font-medium max-w-full"
              >
                {filteredBusinessAccounts.length === 0 ? (
                  <option value="">
                    No {accountContextType === 'TRAVEL_AGENCY' ? 'Travel Agency' : 'Corporate'} accounts found
                  </option>
                ) : (
                  filteredBusinessAccounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name} ({acc.code}) — {acc.markupPercentage}% Markup | Bal:{' '}
                      {formatCurrency(acc.wallet?.availableBalance ?? acc.wallet?.balance ?? 0)}
                    </option>
                  ))
                )}
              </select>
            )}
          </div>

          {currentAccount ? (
            <div className="flex items-center space-x-2 text-xs text-amber-300 bg-amber-950/40 border border-amber-900/60 px-3 py-1 rounded-lg">
              <Percent className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>Applying <strong>{currentAccount.markupPercentage}%</strong> configured markup for {currentAccount.name}</span>
            </div>
          ) : accountContextType === 'CUSTOMER' ? (
            <div className="flex items-center space-x-2 text-xs text-sky-300 bg-sky-950/40 border border-sky-900/60 px-3 py-1 rounded-lg">
              <Percent className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              <span>
                Customer (Individual) Mode: applying{' '}
                <strong>
                  {customerDefaultMarkup !== null ? `${customerDefaultMarkup}%` : 'default'} retail customer markup
                </strong>
              </span>
            </div>
          ) : (
            <div className="flex items-center space-x-2 text-xs text-emerald-300 bg-emerald-950/40 border border-emerald-900/60 px-3 py-1 rounded-lg">
              <Percent className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>Admin Direct Mode: booking at <strong>Original Provider Fare (0% Markup)</strong></span>
            </div>
          )}
        </div>
      </div>

      {/* Flight Search Form (Redirects to Unified /flights Listing & Booking Flow) */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
        <div className="flex items-center justify-between pb-4 mb-4 border-b border-slate-100">
          <div className="flex items-center space-x-2 text-slate-800 font-bold text-sm">
            <Search className="w-4 h-4 text-brand-600" />
            <span>Search Live Airline Availability (Flight Provider)</span>
          </div>
          <span className="text-xs text-slate-500">Live Provider Connected</span>
        </div>

        <FlightSearchForm
          targetRoute="/flights"
          extraParams={{
            adminContext: accountContextType,
            accountId: selectedAccountId || undefined,
          }}
        />
      </div>
    </div>
  );
}

export default function AdminFlightsPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-center text-sm text-slate-500">
          Loading Super Admin flight search terminal...
        </div>
      }
    >
      <AdminFlightSearchContent />
    </Suspense>
  );
}
