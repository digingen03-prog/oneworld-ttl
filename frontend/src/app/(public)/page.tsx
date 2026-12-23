import React from 'react';
import Link from 'next/link';
import { Plane, ShieldCheck, Wallet, ArrowRight, CheckCircle2 } from 'lucide-react';
import { FlightSearchForm } from '@/features/flights/flight-search-form';
import { AirlineLogo } from '@/components/flights/airline-logo';

export default function HomePage() {
  return (
    <div className="space-y-16 pb-16">
      {/* Hero Section: One section per screen at 1440x900 */}
      <section className="relative min-h-[calc(100vh-4rem)] flex items-center justify-center bg-gradient-to-b from-slate-900 via-brand-900 to-slate-950 text-white py-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 w-full">
          <div className="text-center max-w-3xl mx-auto mb-8 space-y-4">
            <h1 className="text-3xl sm:text-4xl md:text-5xl font-extrabold tracking-tight text-white leading-tight">
              Fly Anywhere with Confidence.
            </h1>
            <p className="text-base text-slate-300">
              Direct low-cost and full-service carrier inventory, instant e-tickets, and dedicated B2B financial wallet management for agencies and corporate partners.
            </p>
          </div>

          {/* Embedded Real Flight Search Form */}
          <div className="max-w-5xl mx-auto">
            <FlightSearchForm />
          </div>

          {/* Partner Airline Trust Bar */}
          <div className="mt-8 text-center">
            <p className="text-xs font-semibold tracking-wider uppercase text-slate-400 mb-3">
              Direct Airline Connectivity with Major Carriers
            </p>
            <div className="flex flex-wrap items-center justify-center gap-4 text-sm font-semibold text-slate-300">
              {[
                { code: '6E', name: 'IndiGo' },
                { code: 'AI', name: 'Air India' },
                { code: 'EK', name: 'Emirates' },
                { code: 'SQ', name: 'Singapore Airlines' },
                { code: 'QR', name: 'Qatar Airways' },
              ].map((carrier) => (
                <span
                  key={carrier.code}
                  className="inline-flex items-center gap-2 px-3 py-1.5 bg-white/5 rounded-md border border-white/10"
                >
                  <AirlineLogo airlineCode={carrier.code} airlineName={carrier.name} size="xs" />
                  <span>
                    {carrier.name} ({carrier.code})
                  </span>
                </span>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Commercial Capabilities Section */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center max-w-2xl mx-auto mb-12 space-y-2">
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Tailored for Travelers and Travel Businesses
          </h2>
          <p className="text-sm text-slate-600">
            Whether booking an individual journey or managing multi-million rupee agency booking allocations, One World provides an immutable financial and booking core.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          {/* Card 1 */}
          <div className="bg-white p-8 rounded-2xl border border-slate-200 shadow-card hover-lift space-y-4">
            <div className="w-12 h-12 rounded-xl bg-brand-50 flex items-center justify-center text-brand-700">
              <Plane className="w-6 h-6" />
            </div>
            <h3 className="text-lg font-bold text-slate-900">Direct Flight Engine</h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Real-time fare rules, instant LCC ticketing, and full-service GDS PNR creation. Guaranteed fare quotes with zero hidden markups.
            </p>
            <ul className="text-xs text-slate-600 space-y-2 pt-2">
              <li className="flex items-center">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 mr-2" />
                Live seat maps, meal, and baggage SSR
              </li>
              <li className="flex items-center">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 mr-2" />
                Automated e-ticket and invoice generation
              </li>
            </ul>
          </div>

          {/* Card 2 */}
          <div className="bg-white p-8 rounded-2xl border border-slate-200 shadow-card hover-lift space-y-4">
            <div className="w-12 h-12 rounded-xl bg-emerald-50 flex items-center justify-center text-emerald-700">
              <Wallet className="w-6 h-6" />
            </div>
            <h3 className="text-lg font-bold text-slate-900">B2B Financial Wallets</h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Distribute verified booking credits from central provider deposits to travel agencies and corporate departments with zero overdraft risk.
            </p>
            <ul className="text-xs text-slate-600 space-y-2 pt-2">
              <li className="flex items-center">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 mr-2" />
                Two-phase atomic wallet reservation
              </li>
              <li className="flex items-center">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 mr-2" />
                Automated refund credits on verified cancellations
              </li>
            </ul>
          </div>

          {/* Card 3 */}
          <div className="bg-white p-8 rounded-2xl border border-slate-200 shadow-card hover-lift space-y-4">
            <div className="w-12 h-12 rounded-xl bg-amber-50 flex items-center justify-center text-amber-700">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <h3 className="text-lg font-bold text-slate-900">Double-Entry Ledger</h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Built on banking-grade double-entry accounting. Every rupee top-up, allocation, and deduction is balanced, auditable, and immutable.
            </p>
            <ul className="text-xs text-slate-600 space-y-2 pt-2">
              <li className="flex items-center">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 mr-2" />
                Balanced journal entries for all operations
              </li>
              <li className="flex items-center">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 mr-2" />
                Real-time statement reconciliation
              </li>
            </ul>
          </div>
        </div>
      </section>

      {/* B2B Partner CTA */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="bg-brand-900 rounded-3xl p-8 md:p-12 text-white flex flex-col md:flex-row items-center justify-between gap-8">
          <div className="space-y-3 max-w-xl">
            <h3 className="text-2xl font-bold tracking-tight">Are you a Travel Agency or Corporate Company?</h3>
            <p className="text-sm text-slate-300">
              Access wholesale provider fares and flexible internal wallet allocations with One World Tours and Travel.
            </p>
          </div>
          <Link
            href="/support"
            className="inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 px-6 py-3 rounded-xl bg-white text-brand-900 hover:bg-slate-100 font-bold text-sm transition-colors shadow-sm"
          >
            <span>Contact B2B Onboarding</span>
            <ArrowRight className="w-4 h-4 shrink-0" />
          </Link>
        </div>
      </section>
    </div>
  );
}
