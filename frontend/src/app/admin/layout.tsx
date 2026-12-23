'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { apiClient } from '@/lib/api-client';
import { formatCurrency, unwrapData } from '@/lib/utils';
import { getPortalRedirectIfUnauthorized } from '@/lib/portal-guard';
import { HeaderProfileMenu } from '@/components/navigation/header-profile-menu';
import {
  ShieldAlert,
  Compass,
  Building2,
  Users,
  Plane,
  Coins,
  Send,
  Layers,
  BarChart3,
  Percent,
  Settings,
  LogOut,
  Search,
  User,
  CalendarClock,
  Wallet,
  Menu,
  X,
} from 'lucide-react';

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [authorized, setAuthorized] = useState(false);
  const [systemMode, setSystemMode] = useState<{
    liveTicketingEnabled: boolean;
    environmentLabel?: string;
    ticketingLabel?: string;
    modeLabel: string;
    tboEnvironment: string;
    nodeEnv: string;
  } | null>(null);
  const [providerWallet, setProviderWallet] = useState<{
    unallocatedBalance: number;
    verifiedBalance: number;
    currency: string;
  } | null>(null);

  const fetchProviderWallet = useCallback(async () => {
    const token =
      typeof window !== 'undefined' ? localStorage.getItem('oneworld_access_token') : null;
    if (!token) return;
    try {
      const res: any = await apiClient.get('/admin/provider-wallet');
      const data = unwrapData<any>(res, null);
      if (data) {
        setProviderWallet({
          unallocatedBalance: Number(data.unallocatedBalance ?? 0),
          verifiedBalance: Number(data.verifiedBalance ?? 0),
          currency: data.currency || 'INR',
        });
      }
    } catch {
      // non-blocking indicator
    }
  }, []);

  useEffect(() => {
    const token =
      typeof window !== 'undefined' ? localStorage.getItem('oneworld_access_token') : null;
    if (!token) {
      router.replace(`/login?redirect=${encodeURIComponent(pathname || '/admin/dashboard')}`);
      return;
    }

    let cancelled = false;
    apiClient
      .get('/auth/me')
      .then((res: any) => {
        if (cancelled) return;
        const me = unwrapData<any>(res, null);
        const redirectTarget = getPortalRedirectIfUnauthorized(me, 'SUPER_ADMIN');
        if (redirectTarget) {
          router.replace(redirectTarget);
          return;
        }
        setAuthorized(true);
        apiClient
          .get('/admin/system-mode')
          .then((modeRes: any) => {
            const data = modeRes?.data || modeRes;
            if (data?.modeLabel) setSystemMode(data);
          })
          .catch(() => {
            // non-blocking indicator
          });
        fetchProviderWallet();
      })
      .catch(() => {
        if (!cancelled) {
          router.replace(`/login?redirect=${encodeURIComponent(pathname || '/admin/dashboard')}`);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [pathname, router, fetchProviderWallet]);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [mobileMenuOpen]);

  useEffect(() => {
    const handleWalletRefresh = () => {
      fetchProviderWallet();
    };
    window.addEventListener('oneworld-wallet-updated', handleWalletRefresh);
    window.addEventListener('focus', handleWalletRefresh);
    return () => {
      window.removeEventListener('oneworld-wallet-updated', handleWalletRefresh);
      window.removeEventListener('focus', handleWalletRefresh);
    };
  }, [fetchProviderWallet]);

  const navGroups = [
    {
      title: 'Operations',
      items: [
        { label: 'Overview', href: '/admin/dashboard', icon: BarChart3 },
        { label: 'Flight Search & Booking', href: '/admin/flights', icon: Search },
        { label: 'All Bookings', href: '/admin/bookings', icon: Plane },
        { label: 'Post-Booking & Refunds', href: '/admin/post-booking', icon: CalendarClock },
        { label: 'Pricing & Markups', href: '/admin/pricing', icon: Percent },
        { label: 'Customer Accounts', href: '/admin/customers', icon: Users },
        { label: 'Agencies & Corporate', href: '/admin/business-accounts', icon: Building2 },
      ],
    },
    {
      title: 'Financial Core',
      items: [
        { label: 'Provider Wallet', href: '/admin/provider-wallet', icon: Coins },
        { label: 'Wallet Allocations', href: '/admin/wallet-allocations', icon: Send },
        { label: 'General Ledger', href: '/admin/transactions', icon: Layers },
        { label: 'Platform Settings', href: '/admin/settings', icon: Settings },
        { label: 'Profile & Security', href: '/admin/profile', icon: User },
      ],
    },
  ];

  if (!authorized) {
    return (
      <div className="min-h-screen bg-slate-100 flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-slate-900 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 overflow-x-clip max-w-full">
      {/* Mobile / Tablet Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/60 backdrop-blur-xs lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Super Admin Sidebar (Drawer below lg, Fixed on lg+) */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-64 bg-slate-900 text-slate-300 border-r border-slate-800 flex flex-col transform transition-transform duration-200 ease-out lg:z-40 lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="p-5 border-b border-slate-800 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center space-x-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-brand-700 flex items-center justify-center text-white shadow-sm shrink-0">
              <Compass className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <span className="font-extrabold text-sm tracking-tight text-white block truncate">
                ONE WORLD
              </span>
              <span className="text-[10px] font-bold text-emerald-400 uppercase tracking-widest flex items-center">
                <ShieldAlert className="w-3 h-3 mr-1 shrink-0" />
                Super Admin
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close navigation menu"
            className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 p-4 space-y-6 overflow-y-auto">
          {navGroups.map((group) => (
            <div key={group.title} className="space-y-1">
              <h3 className="px-3 text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-2">
                {group.title}
              </h3>
              {group.items.map((item) => {
                const Icon = item.icon;
                const isActive = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`flex items-center space-x-3 px-3 py-2 rounded-lg text-xs transition-all ${
                      isActive
                        ? 'bg-brand-700 text-white font-semibold shadow-sm'
                        : 'text-slate-400 font-medium hover:bg-slate-800 hover:text-white'
                    }`}
                  >
                    <Icon className={`w-4 h-4 ${isActive ? 'text-white' : 'text-slate-400'}`} />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="p-4 border-t border-slate-800 shrink-0">
          <Link
            href="/"
            className="flex items-center space-x-3 px-3 py-2 rounded-lg text-xs font-medium text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          >
            <LogOut className="w-4 h-4" />
            <span>Exit to Public Site</span>
          </Link>
        </div>
      </aside>

      {/* Main Administrative Workplace */}
      <div className="lg:pl-64 min-h-screen flex flex-col min-w-0 max-w-full overflow-x-clip">
        <header className="sticky top-0 z-30 min-h-16 bg-white border-b border-slate-200 px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2 shadow-sm">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-1 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider truncate">
              Management Portal
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 sm:gap-2.5 text-xs">
            <Link
              href="/admin/provider-wallet"
              aria-label="Provider Wallet"
              title={
                providerWallet
                  ? `Provider Wallet Pool: ${formatCurrency(providerWallet.unallocatedBalance, providerWallet.currency)} | Verified Escrow: ${formatCurrency(providerWallet.verifiedBalance, providerWallet.currency)}`
                  : 'Provider Wallet'
              }
              className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 px-3 py-1 bg-indigo-50 border border-indigo-200 rounded-full text-indigo-900 font-bold hover:bg-indigo-100 transition-colors"
            >
              <Wallet className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
              <span className="font-mono tabular-nums">
                {providerWallet
                  ? formatCurrency(providerWallet.unallocatedBalance, providerWallet.currency)
                  : '—'}
              </span>
            </Link>
            {systemMode && (
              <span
                title={`Controlled strictly by server-side deployment configuration (TBO_ENVIRONMENT=${systemMode.tboEnvironment}, TBO_LIVE_TICKETING_ENABLED=${String(systemMode.liveTicketingEnabled)})`}
                className={`hidden sm:inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 px-2.5 py-1 font-bold rounded-md border ${
                  systemMode.tboEnvironment === 'PRODUCTION' && systemMode.liveTicketingEnabled
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                    : 'bg-amber-50 text-amber-800 border-amber-300'
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    systemMode.tboEnvironment === 'PRODUCTION' && systemMode.liveTicketingEnabled
                      ? 'bg-emerald-500'
                      : 'bg-amber-500'
                  }`}
                />
                {systemMode.modeLabel}
              </span>
            )}
            <span className="hidden lg:inline-flex items-center whitespace-nowrap shrink-0 px-2.5 py-1 bg-emerald-50 text-emerald-700 font-bold rounded-md border border-emerald-200">
              Role: SUPER_ADMIN
            </span>
            <HeaderProfileMenu
              avatarClassName="bg-slate-900 text-white"
              fallbackInitials="SA"
            />
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
