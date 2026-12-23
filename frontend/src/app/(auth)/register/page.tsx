'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Compass, ArrowRight, AlertCircle, ShieldCheck, Eye, EyeOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { apiClient } from '@/lib/api-client';

export default function RegisterPage() {
  const router = useRouter();
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setErrorMessage(null);

    try {
      const response: any = await apiClient.post('/auth/register', {
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        email: email.trim().toLowerCase(),
        phone: phone.trim(),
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
        router.push('/customer/dashboard');
      } else {
        router.push('/login');
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Registration failed. Please check your details.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-lg w-full space-y-8 bg-white p-8 rounded-2xl border border-slate-200 shadow-modal">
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
            Create Customer Account
          </h2>
          <p className="text-xs text-slate-500">
            Sign up to search flights, review live fare rules, and book journeys.
          </p>
        </div>

        {errorMessage && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 flex items-start space-x-2 text-xs text-red-700">
            <AlertCircle className="w-4 h-4 shrink-0 text-red-600 mt-0.5" />
            <span>{errorMessage}</span>
          </div>
        )}

        <form onSubmit={handleRegister} className="space-y-4 pt-2">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              id="firstName"
              label="First Name"
              placeholder="Aarav"
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              required
            />
            <Input
              id="lastName"
              label="Last Name"
              placeholder="Sharma"
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
              required
            />
          </div>

          <Input
            id="email"
            type="email"
            label="Email Address"
            placeholder="aarav.sharma@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />

          <Input
            id="phone"
            type="tel"
            label="Mobile Number"
            placeholder="+91 9876543210"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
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
                placeholder="Min 10 chars (A-Z, a-z, 0-9, symbol)"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                minLength={10}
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
            <p className="text-[11px] text-slate-500">
              Use at least 10 characters with uppercase, lowercase, number, and special character.
            </p>
          </div>

          <Button
            type="submit"
            className="w-full mt-2"
            size="lg"
            isLoading={isLoading}
          >
            <span>Complete Registration</span>
            {!isLoading && <ArrowRight className="w-4 h-4 shrink-0" />}
          </Button>
        </form>

        <div className="pt-4 border-t border-slate-100 text-center text-xs text-slate-500">
          <span>Already registered? </span>
          <Link href="/login" className="text-brand-700 font-semibold hover:underline">
            Sign In here
          </Link>
        </div>

        <div className="bg-slate-50 p-3 rounded-lg border border-slate-200 text-xs text-slate-600 flex items-center space-x-2">
          <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>B2B Travel Agency and Corporate accounts are provisioned via Super Admin.</span>
        </div>
      </div>
    </div>
  );
}
