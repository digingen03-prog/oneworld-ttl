'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { apiClient } from '@/lib/api-client';
import { formatCurrency } from '@/lib/utils';
import {
  CheckCircle2,
  AlertTriangle,
  Percent,
  RefreshCw,
  Save,
} from 'lucide-react';

export default function AdminPlatformSettingsPage() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null,
  );

  // Pricing / Customer Markup State
  const [defaultCustomerMarkupPercent, setDefaultCustomerMarkupPercent] = useState('3.5');
  const [bookingDraftExpiryMinutes, setBookingDraftExpiryMinutes] = useState('30');

  const hydrateFromResponse = (data: any) => {
    if (!data) return;
    if (data.pricing) {
      setDefaultCustomerMarkupPercent(String(data.pricing.defaultCustomerMarkupPercent ?? 3.5));
      setBookingDraftExpiryMinutes(String(data.pricing.bookingDraftExpiryMinutes ?? 30));
    }
    setUpdatedAt(data.updatedAt || null);
  };

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setFeedback(null);
    try {
      const res: any = await apiClient.get('/admin/platform-settings');
      hydrateFromResponse(res?.data || res);
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Failed to load platform settings.' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  const handleSave = async (_section: 'all' | 'markup' = 'markup') => {
    setSaving(true);
    setFeedback(null);

    const custMarkup = parseFloat(defaultCustomerMarkupPercent);
    const draftExpiry = parseInt(bookingDraftExpiryMinutes, 10);

    if (isNaN(custMarkup) || custMarkup < 0 || custMarkup > 50) {
      setFeedback({ type: 'error', text: 'Customer Markup % must be between 0 and 50.' });
      setSaving(false);
      return;
    }

    if (isNaN(draftExpiry) || draftExpiry < 5 || draftExpiry > 180) {
      setFeedback({
        type: 'error',
        text: 'Booking Draft Expiry must be between 5 and 180 minutes.',
      });
      setSaving(false);
      return;
    }

    const payload = {
      pricing: {
        defaultCustomerMarkupPercent: custMarkup,
        bookingDraftExpiryMinutes: draftExpiry,
      },
    };

    try {
      const res: any = await apiClient.put('/admin/platform-settings', payload);
      hydrateFromResponse(res?.data || res);
      setFeedback({
        type: 'success',
        text: 'Platform settings saved securely and applied immediately.',
      });
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Failed to save platform settings.' });
    } finally {
      setSaving(false);
    }
  };

  const sampleProviderFare = 5000;
  const parsedCustomerMarkup = Math.max(0, parseFloat(defaultCustomerMarkupPercent) || 0);
  const sampleMarkupAmount = Math.round(sampleProviderFare * (parsedCustomerMarkup / 100) * 100) / 100;
  const sampleSellingPrice = sampleProviderFare + sampleMarkupAmount;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Platform Settings</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Configure direct customer markup % and booking draft expiry defaults.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {updatedAt && (
            <span className="text-[11px] text-slate-500 hidden sm:inline">
              Last saved: {new Date(updatedAt).toLocaleString()}
            </span>
          )}
          <Button variant="outline" size="sm" onClick={loadSettings} disabled={loading}>
            <RefreshCw className={`w-4 h-4 shrink-0 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </Button>
          <Button size="sm" onClick={() => handleSave('all')} isLoading={saving} disabled={saving || loading}>
            {!saving && <Save className="w-4 h-4 shrink-0" />}
            <span>{saving ? 'Saving...' : 'Save All Changes'}</span>
          </Button>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`p-4 rounded-xl border text-xs font-medium flex items-center gap-2.5 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Section Header */}
      <div className="flex border-b border-slate-200 gap-2 overflow-x-auto">
        <div className="flex items-center gap-2 px-4 py-2.5 text-xs font-bold border-b-2 border-brand-700 text-brand-800 whitespace-nowrap">
          <Percent className="w-4 h-4" />
          <span>Customer Markup &amp; Pricing</span>
        </div>
      </div>

      {/* Customer Markup & Pricing */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <Card className="lg:col-span-2">
            <CardHeader className="border-b border-slate-100 pb-4">
              <CardTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Percent className="w-4 h-4 text-brand-700" />
                Direct Customer Markup Configuration
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-5 space-y-5 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="font-bold text-slate-700 uppercase tracking-wider block">
                    Direct Customer Markup (%) *
                  </label>
                  <Input
                    type="number"
                    step="0.1"
                    min="0"
                    max="50"
                    value={defaultCustomerMarkupPercent}
                    onChange={(e) => setDefaultCustomerMarkupPercent(e.target.value)}
                  />
                  <p className="text-[11px] text-slate-500">
                    Applied automatically to unauthenticated guests &amp; Individual customers.
                    Travel Agency and Corporate markups are configured individually per account under Agencies &amp; Corporate.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <label className="font-bold text-slate-700 uppercase tracking-wider block">
                    Unpaid Draft Expiry (Minutes)
                  </label>
                  <Input
                    type="number"
                    min="5"
                    max="180"
                    value={bookingDraftExpiryMinutes}
                    onChange={(e) => setBookingDraftExpiryMinutes(e.target.value)}
                  />
                  <p className="text-[11px] text-slate-500">
                    Draft booking holds expire automatically after this duration if payment is not completed.
                  </p>
                </div>
              </div>

              <div className="pt-2">
                <Button onClick={() => handleSave('markup')} disabled={saving}>
                  <Save className="w-4 h-4 mr-1.5" />
                  {saving ? 'Saving Markup...' : 'Save Markup Settings'}
                </Button>
              </div>
            </CardContent>
          </Card>

          {/* Live Calculation Preview */}
          <Card className="bg-slate-900 text-white border-slate-800">
            <CardHeader className="border-b border-slate-800 pb-3">
              <CardTitle className="text-sm font-bold text-white">Live Fare Preview</CardTitle>
            </CardHeader>
            <CardContent className="pt-4 space-y-3 text-xs font-mono">
              <div className="flex justify-between text-slate-400">
                <span>Sample Airline Net Fare:</span>
                <span className="text-white font-bold">
                  {formatCurrency(sampleProviderFare, 'INR')}
                </span>
              </div>
              <div className="flex justify-between text-emerald-400">
                <span>Customer Markup ({parsedCustomerMarkup}%):</span>
                <span className="font-bold">
                  +{formatCurrency(sampleMarkupAmount, 'INR')}
                </span>
              </div>
              <div className="flex justify-between pt-3 border-t border-slate-700 text-sm font-bold">
                <span>Customer Sees:</span>
                <span className="text-emerald-300">
                  {formatCurrency(sampleSellingPrice, 'INR')}
                </span>
              </div>
              <p className="text-[11px] font-sans text-slate-400 pt-2 leading-relaxed">
                Currency is determined dynamically from the airline fare response. Customers never
                see the original airline net fare or markup breakdown, and Super Admin direct
                bookings on <span className="text-white font-semibold">/admin/flights</span> remain
                at 0% markup (original provider fare).
              </p>
            </CardContent>
          </Card>
        </div>
    </div>
  );
}
