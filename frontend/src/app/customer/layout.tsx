'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Compass, Plane, User, LogOut, Building2, Menu, X, CreditCard, LifeBuoy } from 'lucide-react';
import { apiClient } from '@/lib/api-client';
import { unwrapData, extractBusinessAccount } from '@/lib/utils';
import { getPortalRedirectIfUnauthorized } from '@/lib/portal-guard';
import { NotificationBell } from '@/components/notifications/notification-bell';
import { HeaderProfileMenu } from '@/components/navigation/header-profile-menu';

export default function CustomerLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [userProfile, setUserProfile] = useState<any>(null);
  const [authorized, setAuthorized] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const fetchMe = async () => {
      const token = typeof window !== 'undefined' ? localStorage.getItem('oneworld_access_token') : null;
      if (!token) {
        router.replace('/login');
        return;
      }
      try {
        const data: any = await apiClient.get('/auth/me');
        if (cancelled) return;
        const me = unwrapData<any>(data, null);
        const redirectTarget = getPortalRedirectIfUnauthorized(me, 'INDIVIDUAL');
        if (redirectTarget) {
          router.replace(redirectTarget);
          return;
        }
        setUserProfile(me);
        setAuthorized(true);
      } catch (err) {
        console.error('Failed to load profile in customer layout', err);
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
  }, [pathname]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [mobileMenuOpen]);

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

  const businessAccount = extractBusinessAccount(userProfile);

  const navItems = [
    { label: 'Overview', href: '/customer/dashboard', icon: Compass },
    { label: 'Bookings & Trips', href: '/customer/bookings', icon: Plane },
    { label: 'Payments & Refunds', href: '/customer/payments', icon: CreditCard },
    { label: 'Book Flights', href: '/flights', icon: Plane },
    { label: 'Support', href: '/customer/support', icon: LifeBuoy },
    { label: 'Profile & Security', href: '/customer/profile', icon: User },
  ];

  if (!authorized) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-brand-800 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 overflow-x-clip max-w-full">
      {/* Mobile / Tablet Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/60 backdrop-blur-xs lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Customer Sidebar (Drawer below lg, Fixed on lg+) */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-64 bg-white border-r border-slate-200 flex flex-col transform transition-transform duration-200 ease-out lg:z-40 lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="p-5 border-b border-slate-100 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center space-x-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-brand-800 flex items-center justify-center text-white shadow-sm shrink-0">
              <Compass className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <span className="font-extrabold text-sm tracking-tight text-slate-900 block truncate">
                ONE WORLD
              </span>
              <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest block truncate">
                {businessAccount ? businessAccount.type : 'Customer Portal'}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close navigation menu"
            className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Business Account Banner if Agency/Corporate */}
        {businessAccount && (
          <div className="p-3 mx-3 mt-3 bg-brand-50 border border-brand-100 rounded-xl text-xs space-y-1">
            <div className="flex items-center gap-1.5 font-bold text-brand-900">
              <Building2 className="w-3.5 h-3.5 shrink-0 text-brand-700" />
              <span className="truncate">{businessAccount.name}</span>
            </div>
            <p className="text-[11px] text-brand-700">
              Account Code: <span className="font-mono font-bold">{businessAccount.code || 'B2B'}</span>
            </p>
          </div>
        )}

        <nav className="flex-1 p-4 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center space-x-3 px-3 py-2.5 rounded-lg text-xs transition-all ${
                  isActive
                    ? 'bg-brand-50 text-brand-800 font-semibold'
                    : 'text-slate-600 font-medium hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <Icon className={`w-4 h-4 ${isActive ? 'text-brand-700' : 'text-slate-400'}`} />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-100 shrink-0">
          <button
            onClick={handleSignOut}
            className="w-full flex items-center space-x-3 px-3 py-2 rounded-lg text-xs font-medium text-rose-600 hover:bg-rose-50 transition-colors text-left"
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
              {businessAccount ? `${businessAccount.name} • Workspace` : 'Traveler Portal'}
            </h2>
          </div>
          <div className="flex items-center gap-2 sm:gap-3 text-xs shrink-0">
            <NotificationBell />
            <span className="text-slate-600 font-medium hidden md:inline">
              {userProfile?.customer?.firstName
                ? `${userProfile.customer.firstName} ${userProfile.customer.lastName || ''}`
                : userProfile?.email || 'Authenticated User'}
            </span>
            <HeaderProfileMenu
              user={userProfile}
              avatarClassName="bg-brand-100 text-brand-800"
              fallbackInitials="OW"
            />
          </div>
        </header>
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
