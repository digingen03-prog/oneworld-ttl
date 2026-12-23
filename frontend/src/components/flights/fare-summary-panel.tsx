'use client';

import React, { useState } from 'react';
import { ChevronDown, ChevronUp, ShieldCheck, Receipt } from 'lucide-react';
import { formatCurrency } from '@/lib/utils';

export interface FareSummaryProps {
  currency?: string;
  baseFare: number;
  taxes: number;
  addOnsTotal?: number;
  discount?: number;
  totalPayable: number;
  /** Strictly populated only for authorized SUPER_ADMIN responses */
  providerBase?: number;
  markupAmount?: number;
  isSuperAdmin?: boolean;
  passengerSummaryLabel?: string;
  footerSlot?: React.ReactNode;
}

/**
 * Reusable sticky right-column Fare Summary (desktop) and collapsible summary (mobile).
 * Strictly honors portal confidentiality: internal provider cost & ONE WORLD markup
 * are rendered ONLY when isSuperAdmin is true and backend supplied those fields.
 */
export function FareSummaryPanel({
  currency = 'INR',
  baseFare,
  taxes,
  addOnsTotal = 0,
  discount = 0,
  totalPayable,
  providerBase,
  markupAmount,
  isSuperAdmin = false,
  passengerSummaryLabel,
  footerSlot,
}: FareSummaryProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const breakdownRows = (
    <div className="space-y-2.5 text-sm">
      <div className="flex items-center justify-between text-slate-600">
        <span>Base Fare {passengerSummaryLabel ? `(${passengerSummaryLabel})` : ''}</span>
        <span className="font-semibold text-slate-900 font-mono">
          {formatCurrency(baseFare, currency)}
        </span>
      </div>
      <div className="flex items-center justify-between text-slate-600">
        <span>Taxes & Surcharges</span>
        <span className="font-semibold text-slate-900 font-mono">
          {formatCurrency(taxes, currency)}
        </span>
      </div>
      {addOnsTotal > 0 && (
        <div className="flex items-center justify-between text-slate-600">
          <span>Selected Add-ons (SSR)</span>
          <span className="font-semibold text-slate-900 font-mono">
            {formatCurrency(addOnsTotal, currency)}
          </span>
        </div>
      )}
      {discount > 0 && (
        <div className="flex items-center justify-between text-emerald-700">
          <span>Discount</span>
          <span className="font-semibold font-mono">-{formatCurrency(discount, currency)}</span>
        </div>
      )}

      {isSuperAdmin && providerBase !== undefined && (
        <div className="mt-3 pt-3 border-t border-dashed border-amber-300 bg-amber-50/70 -mx-2 px-2.5 py-2 rounded-lg space-y-1.5 text-xs">
          <div className="font-bold uppercase tracking-wider text-amber-800 text-[10px]">
            Super Admin Internal Breakdown
          </div>
          <div className="flex items-center justify-between text-amber-900">
            <span>Provider Base Fare</span>
            <span className="font-mono font-semibold">{formatCurrency(providerBase, currency)}</span>
          </div>
          {markupAmount !== undefined && (
            <div className="flex items-center justify-between text-amber-900">
              <span>ONE WORLD Markup</span>
              <span className="font-mono font-semibold">{formatCurrency(markupAmount, currency)}</span>
            </div>
          )}
        </div>
      )}

      <div className="pt-3 mt-2 border-t border-slate-200 flex items-baseline justify-between">
        <div>
          <div className="text-sm font-bold text-slate-900">Total Payable</div>
          <div className="text-[11px] text-slate-500">Backend-verified authoritative fare</div>
        </div>
        <div className="text-2xl font-black text-brand-900 font-mono">
          {formatCurrency(totalPayable, currency)}
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Sticky Fare Summary */}
      <aside className="hidden lg:block sticky top-24 bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2 font-bold text-slate-900 text-base">
            <Receipt className="w-4 h-4 text-brand-700" />
            <span>Fare Summary</span>
          </div>
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
            <ShieldCheck className="w-3 h-3" />
            Verified
          </span>
        </div>
        {breakdownRows}
        {footerSlot && <div className="pt-2">{footerSlot}</div>}
      </aside>

      {/* Mobile Collapsible Fare Summary */}
      <div className="lg:hidden bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          className="w-full px-4 py-3.5 flex items-center justify-between text-left bg-slate-50/70"
        >
          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Fare Summary
            </div>
            <div className="text-lg font-black text-brand-900 font-mono">
              {formatCurrency(totalPayable, currency)}
            </div>
          </div>
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700">
            {mobileOpen ? 'Hide details' : 'View breakdown'}
            {mobileOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </span>
        </button>
        {mobileOpen && (
          <div className="p-4 border-t border-slate-100 space-y-4">
            {breakdownRows}
            {footerSlot && <div className="pt-2">{footerSlot}</div>}
          </div>
        )}
      </div>
    </>
  );
}
