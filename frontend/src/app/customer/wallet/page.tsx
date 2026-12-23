'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { apiClient } from '@/lib/api-client';
import { unwrapData } from '@/lib/utils';
import { resolveUserPortal } from '@/lib/portal-guard';

/**
 * Individual customers do not have access to B2B business wallet functionality.
 * Redirects each role/account type to its authorized destination.
 */
export default function CustomerWalletRedirectPage() {
  const router = useRouter();

  useEffect(() => {
    const token =
      typeof window !== 'undefined' ? localStorage.getItem('oneworld_access_token') : null;
    if (!token) {
      router.replace('/login');
      return;
    }

    apiClient
      .get('/auth/me')
      .then((res: any) => {
        const me = unwrapData<any>(res, null);
        const portal = resolveUserPortal(me);
        if (portal === 'TRAVEL_AGENCY') {
          router.replace('/agency/wallet');
        } else if (portal === 'CORPORATE') {
          router.replace('/corporate/wallet');
        } else if (portal === 'SUPER_ADMIN') {
          router.replace('/admin/provider-wallet');
        } else {
          router.replace('/customer/dashboard');
        }
      })
      .catch(() => {
        router.replace('/customer/dashboard');
      });
  }, [router]);

  return (
    <div className="min-h-[60vh] flex items-center justify-center">
      <div className="w-8 h-8 border-2 border-brand-800 border-t-transparent rounded-full animate-spin" />
    </div>
  );
}
