'use client';

import { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { apiClient } from '@/lib/api-client';
import { unwrapData } from '@/lib/utils';
import {
  ensureTabSessionIntegrity,
  isSessionAuthenticated,
  markTabActive,
  markTabClosing,
  resolveDashboardRoute,
} from '@/lib/auth-session';

const PROTECTED_PREFIXES = [
  '/admin',
  '/agency',
  '/corporate',
  '/customer',
  '/dashboard',
  '/profile',
];

function isPublicEntryRoute(pathname: string): boolean {
  return pathname === '/' || pathname === '/login' || pathname === '/register';
}

function getSafeRedirectTarget(): string | null {
  if (typeof window === 'undefined') return null;
  const redirectParam = new URLSearchParams(window.location.search).get('redirect');
  if (redirectParam && redirectParam.startsWith('/') && !redirectParam.startsWith('//')) {
    return redirectParam;
  }
  return null;
}

export function SessionManager() {
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    const tabId = ensureTabSessionIntegrity();
    if (!tabId) return;

    let cancelled = false;

    const redirectIfAuthenticatedOnEntry = async () => {
      if (!isPublicEntryRoute(pathname)) return;
      if (!isSessionAuthenticated()) return;

      try {
        // Verify the token is actually accepted by the backend before redirecting
        // to prevent redirect loops with protected portal layouts.
        const res: any = await apiClient.get('/auth/me');
        if (cancelled) return;
        const me = unwrapData<any>(res, null);
        if (!me) return;

        localStorage.setItem('oneworld_user', JSON.stringify(me));
        window.dispatchEvent(new Event('oneworld-auth-changed'));

        const target =
          pathname === '/login' || pathname === '/register'
            ? getSafeRedirectTarget() || resolveDashboardRoute(me)
            : resolveDashboardRoute(me);

        router.replace(target);
      } catch {
        // Do not redirect if /auth/me fails (prevents /login <-> protected route loops)
      }
    };

    void redirectIfAuthenticatedOnEntry();

    let closedForUnload = false;
    const handleTabClose = () => {
      if (closedForUnload) return;
      closedForUnload = true;
      markTabClosing(tabId);
    };

    const handlePageShow = () => {
      closedForUnload = false;
      markTabActive(tabId);
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        markTabActive(tabId);
      }
    };

    const handleStorage = (event: StorageEvent) => {
      if (event.key !== 'oneworld_access_token') return;
      window.dispatchEvent(new Event('oneworld-auth-changed'));

      if (!event.newValue) {
        const isProtected = PROTECTED_PREFIXES.some((prefix) =>
          pathname.startsWith(prefix),
        );
        if (isProtected) {
          router.replace('/login');
        }
      } else if (isPublicEntryRoute(pathname)) {
        void redirectIfAuthenticatedOnEntry();
      }
    };

    window.addEventListener('pagehide', handleTabClose);
    window.addEventListener('beforeunload', handleTabClose);
    window.addEventListener('pageshow', handlePageShow);
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('storage', handleStorage);

    const heartbeat = window.setInterval(() => {
      markTabActive(tabId);
    }, 5000);

    return () => {
      cancelled = true;
      window.clearInterval(heartbeat);
      window.removeEventListener('pagehide', handleTabClose);
      window.removeEventListener('beforeunload', handleTabClose);
      window.removeEventListener('pageshow', handlePageShow);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('storage', handleStorage);
    };
  }, [pathname, router]);

  return null;
}
