'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

export default function DashboardRedirect() {
  const router = useRouter();

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const token = localStorage.getItem('oneworld_access_token');
    const rawUser = localStorage.getItem('oneworld_user');

    if (!token) {
      router.replace('/login');
      return;
    }

    try {
      const user = rawUser ? JSON.parse(rawUser) : null;
      if (user?.role === 'SUPER_ADMIN') {
        router.replace('/admin/dashboard');
      } else if (user?.businessAccountType === 'TRAVEL_AGENCY') {
        router.replace('/agency/dashboard');
      } else if (user?.businessAccountType === 'CORPORATE') {
        router.replace('/corporate/dashboard');
      } else {
        router.replace('/customer/dashboard');
      }
    } catch {
      router.replace('/customer/dashboard');
    }
  }, [router]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50">
      <div className="flex flex-col items-center space-y-3">
        <div className="w-8 h-8 border-2 border-brand-600 border-t-transparent rounded-full animate-spin" />
        <p className="text-xs text-slate-500 font-medium">Redirecting to your account dashboard...</p>
      </div>
    </div>
  );
}
