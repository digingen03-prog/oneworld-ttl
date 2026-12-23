import React from 'react';
import Link from 'next/link';
import { Compass, Shield, CheckCircle2 } from 'lucide-react';

export function Footer() {
  return (
    <footer className="w-full border-t border-slate-200 bg-white text-slate-600">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-8 mb-8">
          <div className="space-y-3">
            <div className="flex items-center space-x-2.5">
              <div className="w-8 h-8 rounded-lg bg-brand-800 flex items-center justify-center text-white">
                <Compass className="w-5 h-5" />
              </div>
              <span className="font-bold tracking-tight text-slate-900 text-sm">
                ONE WORLD TOURS & TRAVEL
              </span>
            </div>
            <p className="text-xs text-slate-500 leading-relaxed">
              Enterprise flight booking, centralized provider deposits, and dedicated B2B financial wallet management.
            </p>
          </div>

          <div>
            <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider mb-3">
              Booking Services
            </h4>
            <ul className="space-y-2 text-xs">
              <li>
                <Link href="/flights" className="hover:text-brand-700">
                  Domestic & International Flights
                </Link>
              </li>
              <li>
                <Link href="/agency/dashboard" className="hover:text-brand-700">
                  Travel Agency Portal
                </Link>
              </li>
              <li>
                <Link href="/corporate/dashboard" className="hover:text-brand-700">
                  Corporate Travel Accounts
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider mb-3">
              Support &amp; Access
            </h4>
            <ul className="space-y-2 text-xs">
              <li>
                <Link href="/support" className="hover:text-brand-700">
                  Help Center &amp; Operations Desk
                </Link>
              </li>
              <li>
                <Link href="/dashboard" className="hover:text-brand-700">
                  Account Dashboard
                </Link>
              </li>
              <li>
                <Link href="/login" className="hover:text-brand-700">
                  Portal Sign In
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider mb-3">
              Security & Compliance
            </h4>
            <div className="space-y-2 text-xs text-slate-500">
              <div className="flex items-center space-x-2">
                <Shield className="w-4 h-4 text-emerald-600" />
                <span>256-Bit TLS In-Transit Encryption</span>
              </div>
              <div className="flex items-center space-x-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                <span>Double-Entry Financial Ledger</span>
              </div>
            </div>
          </div>
        </div>

        <div className="pt-8 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between text-xs text-slate-400">
          <p>© 2026 ONE WORLD TOURS AND TRAVEL. All rights reserved.</p>
          <p>Licensed travel partner. Global Airline Inventory Integration.</p>
        </div>
      </div>
    </footer>
  );
}
