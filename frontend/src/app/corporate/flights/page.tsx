'use client';

import React, { useEffect, useState, Suspense } from 'react';
import { Plane, Wallet } from 'lucide-react';
import { apiClient } from '@/lib/api-client';
import { FlightSearchForm } from '@/features/flights/flight-search-form';
import { formatCurrency, unwrapData, extractBusinessAccount, extractWalletBalances } from '@/lib/utils';

function CorporateFlightsContent() {
  const [accountName, setAccountName] = useState('Corporate');
  const [walletBalance, setWalletBalance] = useState<number | null>(null);

  useEffect(() => {
    apiClient
      .get('/business-wallet')
      .then((res: any) => {
        const data = unwrapData<any>(res, null);
        const acc = extractBusinessAccount(data);
        const bal = extractWalletBalances(data);
        if (acc?.name) setAccountName(acc.name);
        setWalletBalance(bal.availableBalance);
      })
      .catch(() => null);
  }, []);

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 mb-5 border-b border-slate-100">
          <div className="flex items-center space-x-2 text-slate-800 font-bold text-sm">
            <Plane className="w-4 h-4 text-purple-600" />
            <span>Search Corporate Availability &amp; Schedules</span>
          </div>
          <div className="flex items-center gap-3">
            {walletBalance !== null && (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-full">
                <Wallet className="w-3.5 h-3.5" />
                {accountName} Wallet: {formatCurrency(walletBalance)}
              </span>
            )}
            <span className="text-xs text-slate-500">Corporate Pricing · Corporate Wallet Checkout</span>
          </div>
        </div>

        <FlightSearchForm targetRoute="/flights" />
      </div>
    </div>
  );
}

export default function CorporateFlightsPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-center text-sm text-slate-500">
          Loading corporate flight search...
        </div>
      }
    >
      <CorporateFlightsContent />
    </Suspense>
  );
}
