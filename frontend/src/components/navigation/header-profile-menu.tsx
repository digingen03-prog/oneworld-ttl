'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  LayoutDashboard,
  User as UserIcon,
  LogOut,
  ChevronDown,
} from 'lucide-react';
import { apiClient } from '@/lib/api-client';
import { unwrapData } from '@/lib/utils';

export interface ProfileMenuUser {
  email?: string;
  role?: string;
  firstName?: string;
  lastName?: string;
  businessAccountType?: string;
  businessAccountName?: string;
  customer?: {
    firstName?: string;
    lastName?: string;
    memberships?: Array<{
      businessAccount?: {
        type?: string;
        name?: string;
      };
    }>;
  };
}

interface HeaderProfileMenuProps {
  /** Optional pre-loaded user object from a portal layout; falls back to localStorage / /auth/me */
  user?: ProfileMenuUser | null;
  /** Optional avatar color class (e.g. bg-slate-900, bg-brand-700, bg-purple-700) */
  avatarClassName?: string;
  /** Optional fallback initials if name/email are still loading */
  fallbackInitials?: string;
  /** Optional callback after logout completes */
  onLoggedOut?: () => void;
}

function resolveUserMeta(user: ProfileMenuUser | null) {
  const role = user?.role || '';
  const accountType =
    user?.businessAccountType ||
    user?.customer?.memberships?.[0]?.businessAccount?.type ||
    '';

  let dashboardHref = '/customer/dashboard';
  let profileHref = '/customer/profile';
  let roleLabel = 'Customer';

  if (role === 'SUPER_ADMIN') {
    dashboardHref = '/admin/dashboard';
    profileHref = '/admin/profile';
    roleLabel = 'Super Admin';
  } else if (accountType === 'TRAVEL_AGENCY') {
    dashboardHref = '/agency/dashboard';
    profileHref = '/agency/profile';
    roleLabel = 'Travel Agency';
  } else if (accountType === 'CORPORATE') {
    dashboardHref = '/corporate/dashboard';
    profileHref = '/corporate/profile';
    roleLabel = 'Corporate';
  }

  const firstName = user?.customer?.firstName || user?.firstName || '';
  const lastName = user?.customer?.lastName || user?.lastName || '';
  const fullName = `${firstName} ${lastName}`.trim();
  const displayName =
    fullName ||
    user?.businessAccountName ||
    user?.customer?.memberships?.[0]?.businessAccount?.name ||
    (role === 'SUPER_ADMIN' ? 'Super Admin' : user?.email?.split('@')[0] || 'My Account');

  const initials = fullName
    ? `${firstName[0] || ''}${lastName[0] || ''}`.toUpperCase()
    : role === 'SUPER_ADMIN'
      ? 'SA'
      : (displayName[0] || 'U').toUpperCase();

  return {
    dashboardHref,
    profileHref,
    roleLabel,
    displayName,
    email: user?.email || '',
    initials,
  };
}

export function HeaderProfileMenu({
  user: externalUser,
  avatarClassName = 'bg-brand-800 text-white',
  fallbackInitials,
  onLoggedOut,
}: HeaderProfileMenuProps) {
  const router = useRouter();
  const pathname = usePathname();
  const containerRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [localUser, setLocalUser] = useState<ProfileMenuUser | null>(null);

  useEffect(() => {
    if (externalUser) {
      setLocalUser(externalUser);
      return;
    }

    const loadUser = async () => {
      try {
        const raw = localStorage.getItem('oneworld_user');
        if (raw) {
          setLocalUser(JSON.parse(raw));
        }
        const token = localStorage.getItem('oneworld_access_token');
        if (token && !raw) {
          const res: any = await apiClient.get('/auth/me').catch(() => null);
          const data = unwrapData<ProfileMenuUser | null>(res, null);
          if (data) {
            setLocalUser(data);
          }
        }
      } catch {
        // non-blocking
      }
    };

    loadUser();
    const handleSync = () => {
      loadUser();
    };
    window.addEventListener('storage', handleSync);
    window.addEventListener('oneworld-auth-changed', handleSync);
    return () => {
      window.removeEventListener('storage', handleSync);
      window.removeEventListener('oneworld-auth-changed', handleSync);
    };
  }, [externalUser, pathname]);

  // Close dropdown on route change
  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  // Close dropdown on outside click or Escape key
  useEffect(() => {
    if (!open) return;

    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const activeUser = externalUser || localUser;
  const meta = resolveUserMeta(activeUser);
  const badgeInitials = meta.initials || fallbackInitials || 'U';

  const handleLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    setOpen(false);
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
      setLoggingOut(false);
      if (onLoggedOut) onLoggedOut();
      router.push('/login');
    }
  };

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Open profile menu"
        title={meta.displayName}
        className="flex items-center gap-1.5 rounded-full p-0.5 pr-1.5 hover:bg-slate-100 transition-colors focus:outline-none focus:ring-2 focus:ring-brand-600 focus:ring-offset-1"
      >
        <span
          className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-xs shadow-sm ${avatarClassName}`}
        >
          {activeUser ? badgeInitials : <UserIcon className="w-4 h-4" />}
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-slate-500 transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 mt-2 w-60 rounded-xl bg-white border border-slate-200 shadow-xl py-1.5 z-50 text-left"
        >
          {/* User Info Header */}
          <div className="px-3.5 py-2.5 border-b border-slate-100">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold text-slate-900 truncate">{meta.displayName}</p>
              <span className="shrink-0 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                {meta.roleLabel}
              </span>
            </div>
            {meta.email && (
              <p className="text-[11px] text-slate-500 truncate mt-0.5">{meta.email}</p>
            )}
          </div>

          {/* Navigation Links */}
          <div className="py-1">
            <Link
              href={meta.dashboardHref}
              role="menuitem"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2.5 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900 transition-colors"
            >
              <LayoutDashboard className="w-4 h-4 text-slate-400 shrink-0" />
              <span>Dashboard</span>
            </Link>

            <Link
              href={meta.profileHref}
              role="menuitem"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2.5 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900 transition-colors"
            >
              <UserIcon className="w-4 h-4 text-slate-400 shrink-0" />
              <span>Profile</span>
            </Link>
          </div>

          {/* Logout Action */}
          <div className="border-t border-slate-100 pt-1">
            <button
              type="button"
              role="menuitem"
              onClick={handleLogout}
              disabled={loggingOut}
              className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-medium text-rose-600 hover:bg-rose-50 hover:text-rose-700 transition-colors text-left disabled:opacity-50"
            >
              <LogOut className="w-4 h-4 shrink-0" />
              <span>{loggingOut ? 'Logging out...' : 'Logout'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
