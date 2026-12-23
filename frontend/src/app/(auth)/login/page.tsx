'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Compass, ArrowRight, ShieldCheck, AlertCircle, Eye, EyeOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { apiClient } from '@/lib/api-client';

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setErrorMessage(null);

    try {
      const response: any = await apiClient.post('/auth/login', {
        email: email.trim().toLowerCase(),
        password,
      });

      const data = response?.data || response;
      if (data?.accessToken) {
        localStorage.setItem('oneworld_access_token', data.accessToken);
        if (data.refreshToken) {
          localStorage.setItem('oneworld_refresh_token', data.refreshToken);
        }
        if (data.user) {
          localStorage.setItem('oneworld_user', JSON.stringify(data.user));
        }
        window.dispatchEvent(new Event('oneworld-auth-changed'));

        const redirectParam = typeof window !== 'undefined'
          ? new URLSearchParams(window.location.search).get('redirect')
          : null;

        // Strictly allow same-origin relative paths (reject protocol-relative //evil.com)
        if (redirectParam && redirectParam.startsWith('/') && !redirectParam.startsWith('//')) {
          router.push(redirectParam);
        } else if (data.user?.role === 'SUPER_ADMIN') {
          router.push('/admin/dashboard');
        } else if (data.user?.businessAccountType === 'TRAVEL_AGENCY') {
          router.push('/agency/dashboard');
        } else if (data.user?.businessAccountType === 'CORPORATE') {
          router.push('/corporate/dashboard');
        } else {
          router.push('/customer/dashboard');
        }
      } else {
        throw new Error('Authentication response did not contain access token.');
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Invalid email or password.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-md w-full space-y-8 bg-white p-8 rounded-2xl border border-slate-200 shadow-modal">
        <div className="text-center space-y-2">
          <Link href="/" className="inline-flex items-center space-x-2.5">
            <div className="w-10 h-10 rounded-xl bg-brand-800 flex items-center justify-center text-white">
              <Compass className="w-6 h-6" />
            </div>
            <span className="font-extrabold text-lg tracking-tight text-slate-900">
              ONE WORLD
            </span>
          </Link>
          <h2 className="text-xl font-bold text-slate-900 pt-2">
            Sign In to Your Account
          </h2>
          <p className="text-xs text-slate-500">
            Access retail bookings, travel agency portals, or corporate wallets.
          </p>
        </div>

        {errorMessage && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 flex items-start space-x-2 text-xs text-red-700">
            <AlertCircle className="w-4 h-4 shrink-0 text-red-600 mt-0.5" />
            <span>{errorMessage}</span>
          </div>
        )}

        <form onSubmit={handleLogin} className="space-y-4 pt-2">
          <Input
            id="email"
            type="email"
            label="Email Address"
            placeholder="user@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />

          <div className="w-full space-y-1.5">
            <label
              htmlFor="password"
              className="block text-xs font-semibold text-slate-700 tracking-wide uppercase"
            >
              Password
            </label>
            <div className="relative">
              <input
                id="password"
                type={showPassword ? 'text' : 'password'}
                placeholder="••••••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                className="flex h-11 w-full rounded-lg border border-surface-border bg-white px-3 pr-10 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-700 focus:border-transparent transition-all"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="flex items-center justify-end text-xs pt-0.5">
            <Link href="/support" className="text-brand-700 hover:underline font-medium">
              Need help signing in? Contact Support
            </Link>
          </div>

          <Button
            type="submit"
            className="w-full mt-2"
            size="lg"
            isLoading={isLoading}
          >
            <span>Sign In</span>
            {!isLoading && <ArrowRight className="w-4 h-4 shrink-0" />}
          </Button>
        </form>

        <div className="pt-4 border-t border-slate-100 text-center text-xs text-slate-500">
          <span>Don't have an account yet? </span>
          <Link href="/register" className="text-brand-700 font-semibold hover:underline">
            Register here
          </Link>
        </div>

        <div className="bg-slate-50 p-3 rounded-lg border border-slate-200 text-xs text-slate-600 flex items-center space-x-2">
          <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>Centralized authentication with role-based JWT session security.</span>
        </div>
      </div>
    </div>
  );
}
