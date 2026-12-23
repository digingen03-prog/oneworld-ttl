'use client';

import React, { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { apiClient } from '@/lib/api-client';
import { Loader2 } from 'lucide-react';

export default function ProfileRedirectPage() {
  const router = useRouter();

  useEffect(() => {
    const redirectToPortalProfile = async () => {
      const token =
        typeof window !== 'undefined'
          ? window.localStorage.getItem('oneworld_access_token')
          : null;
      if (!token) {
        router.replace('/login');
        return;
      }

      try {
        const res: any = await apiClient.get('/profile');
        const profile = res?.data || res;
        if (profile?.accountType === 'SUPER_ADMIN') {
          router.replace('/admin/profile');
        } else if (profile?.accountType === 'TRAVEL_AGENCY') {
          router.replace('/agency/profile');
        } else if (profile?.accountType === 'CORPORATE') {
          router.replace('/corporate/profile');
        } else {
          router.replace('/customer/profile');
        }
      } catch {
        router.replace('/login');
      }
    };

    redirectToPortalProfile();
  }, [router]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-600 text-sm gap-2">
      <Loader2 className="w-4 h-4 animate-spin text-brand-700" />
      <span>Opening your account profile...</span>
    </div>
  );
}
