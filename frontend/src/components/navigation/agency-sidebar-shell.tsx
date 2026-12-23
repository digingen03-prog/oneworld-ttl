'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Compass, Plane, Wallet, LogOut, Building2, Ticket, User, Menu, X, BarChart3, LifeBuoy } from 'lucide-react';
import {
  formatCurrency,
  unwrapData,
  extractBusinessAccount,
  extractWalletBalances,
} from '@/lib/utils';
import { getPortalRedirectIfUnauthorized } from '@/lib/portal-guard';
import { apiClient } from '@/lib/api-client';
import { NotificationBell } from '@/components/notifications/notification-bell';
import { HeaderProfileMenu } from '@/components/navigation/header-profile-menu';

export function AgencySidebarShell({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [userProfile, setUserProfile] = useState<any>(null);
  const [wallet, setWallet] = useState<any>(null);
  const [authorized, setAuthorized] = useState(false);

  const fetchWallet = useCallback(async () => {
    const token =
      typeof window !== 'undefined' ? localStorage.getItem('oneworld_access_token') : null;
    if (!token) return;
    try {
      const walletData: any = await apiClient.get('/business-wallet').catch(() => null);
      if (walletData) setWallet(unwrapData(walletData, null));
    } catch {
      // non-blocking
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    const fetchMe = async () => {
      const token =
        typeof window !== 'undefined' ? localStorage.getItem('oneworld_access_token') : null;
      if (!token) {
        router.replace('/login');
        return;
      }
      try {
        const userData: any = await apiClient.get('/auth/me');
        if (cancelled) return;
        const me = unwrapData<any>(userData, null);
        const redirectTarget = getPortalRedirectIfUnauthorized(me, 'TRAVEL_AGENCY');
        if (redirectTarget) {
          router.replace(redirectTarget);
          return;
        }
        setUserProfile(me);
        setAuthorized(true);
        const walletData: any = await apiClient.get('/business-wallet').catch(() => null);
        if (!cancelled && walletData) setWallet(unwrapData(walletData, null));
      } catch (err) {
        console.error('Failed to load travel agency layout data', err);
        if (!cancelled) router.replace('/login');
      }
    };
    fetchMe();
    return () => {
      cancelled = true;
    };
  }, [router]);

  useEffect(() => {
    setMobileMenuOpen(false);
    fetchWallet();
  }, [pathname, fetchWallet]);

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
      fetchWallet();
    };
    window.addEventListener('oneworld-wallet-updated', handleWalletRefresh);
    window.addEventListener('focus', handleWalletRefresh);
    return () => {
      window.removeEventListener('oneworld-wallet-updated', handleWalletRefresh);
      window.removeEventListener('focus', handleWalletRefresh);
    };
  }, [fetchWallet]);

  const handleSignOut = async () => {
    try {
      const refreshToken = localStorage.getItem('oneworld_refresh_token');
      await apiClient
        .post('/auth/logout', refreshToken ? { refreshToken } : {})
        .catch(() => null);
    } finally {
      localStorage.removeItem('oneworld_access_token');
      localStorage.removeItem('oneworld_refresh_token');
      localStorage.removeItem('oneworld_user');
      window.dispatchEvent(new Event('oneworld-auth-changed'));
      router.push('/login');
    }
  };

  const businessAccount = extractBusinessAccount(userProfile, wallet);
  const { availableBalance, currency } = extractWalletBalances(wallet, businessAccount);

  const navItems = [
    { label: 'Book Flights', href: '/agency/flights', icon: Plane },
    { label: 'Agency Dashboard', href: '/agency/dashboard', icon: Compass },
    { label: 'Flight Bookings', href: '/agency/bookings', icon: Ticket },
    { label: 'B2B Business Wallet', href: '/agency/wallet', icon: Wallet },
    { label: 'Agency Reports', href: '/agency/reports', icon: BarChart3 },
    { label: 'Support Desk', href: '/agency/support', icon: LifeBuoy },
    { label: 'Profile & Company', href: '/agency/profile', icon: User },
  ];

  if (!authorized) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-brand-800 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 font-sans overflow-x-clip max-w-full">
      {/* Mobile / Tablet Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/60 backdrop-blur-xs lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Travel Agency Sidebar (Drawer below lg, Fixed on lg+) */}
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
              <span className="text-[10px] font-bold text-brand-400 uppercase tracking-widest flex items-center">
                <Building2 className="w-3 h-3 mr-1 shrink-0" />
                Travel Agency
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

        {/* Agency Info Badge in Sidebar */}
        {businessAccount && (
          <div className="p-3 mx-3 mt-3 bg-slate-800/80 border border-slate-700 rounded-xl text-xs space-y-1">
            <div className="flex items-center gap-1.5 font-bold text-white">
              <Building2 className="w-3.5 h-3.5 shrink-0 text-brand-400" />
              <span className="truncate">{businessAccount.name}</span>
            </div>
            <div className="flex justify-between items-center text-[11px] text-slate-400 pt-0.5">
              <span>
                Code:{' '}
                <span className="font-mono text-brand-300 font-bold">
                  {businessAccount.code}
                </span>
              </span>
            </div>
          </div>
        )}

        <nav className="flex-1 p-4 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center space-x-3 px-3 py-2.5 rounded-lg text-xs transition-all ${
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
        </nav>

        <div className="p-4 border-t border-slate-800 shrink-0">
          <button
            onClick={handleSignOut}
            className="w-full flex items-center space-x-3 px-3 py-2 rounded-lg text-xs font-medium text-rose-400 hover:bg-slate-800 hover:text-rose-300 transition-colors text-left"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="lg:pl-64 min-h-screen flex flex-col min-w-0 max-w-full overflow-x-clip">
        <header className="sticky top-0 z-30 min-h-16 bg-white border-b border-slate-200 px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-1 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wider truncate">
              {businessAccount ? `${businessAccount.name} • Agency Portal` : 'Travel Agency Portal'}
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2 sm:gap-3 text-xs shrink-0">
            <NotificationBell />
            <Link
              href="/agency/wallet"
              aria-label="Agency Wallet"
              title={`Agency Wallet: ${formatCurrency(availableBalance, currency)}`}
              className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 px-3 py-1 bg-emerald-50 border border-emerald-200 rounded-full text-emerald-800 font-bold hover:bg-emerald-100 transition-colors"
            >
              <Wallet className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span className="font-mono tabular-nums">{formatCurrency(availableBalance, currency)}</span>
            </Link>
            <span className="text-slate-600 font-medium hidden md:inline">
              {userProfile?.customer?.firstName
                ? `${userProfile.customer.firstName} ${userProfile.customer.lastName || ''}`
                : userProfile?.email || 'Agency Agent'}
            </span>
            <HeaderProfileMenu
              user={userProfile}
              avatarClassName="bg-brand-700 text-white"
              fallbackInitials="AG"
            />
          </div>
        </header>
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
