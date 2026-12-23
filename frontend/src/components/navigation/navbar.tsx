'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Compass, LogIn } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { HeaderProfileMenu } from '@/components/navigation/header-profile-menu';
import { isSessionAuthenticated } from '@/lib/auth-session';

export function Navbar() {
  const pathname = usePathname();
  const [authChecked, setAuthChecked] = useState(false);
  const [isLoggedIn, setIsLoggedIn] = useState(false);

  useEffect(() => {
    const syncAuthState = () => {
      try {
        setIsLoggedIn(isSessionAuthenticated());
      } catch {
        setIsLoggedIn(false);
      } finally {
        setAuthChecked(true);
      }
    };

    syncAuthState();
    window.addEventListener('storage', syncAuthState);
    window.addEventListener('oneworld-auth-changed', syncAuthState);
    return () => {
      window.removeEventListener('storage', syncAuthState);
      window.removeEventListener('oneworld-auth-changed', syncAuthState);
    };
  }, [pathname]);

  return (
    <header className="sticky top-0 z-50 w-full border-b border-slate-200/80 bg-white/95 backdrop-blur-md">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
        {/* Brand Logo */}
        <Link href="/" className="flex items-center space-x-3">
          <div className="w-10 h-10 rounded-xl bg-brand-800 flex items-center justify-center text-white shadow-sm">
            <Compass className="w-6 h-6" />
          </div>
          <div>
            <span className="text-base font-bold tracking-tight text-brand-900 block leading-tight">
              ONE WORLD
            </span>
            <span className="text-[10px] font-semibold text-slate-500 uppercase tracking-widest block">
              Tours &amp; Travel
            </span>
          </div>
        </Link>

        {/* Auth Action: Login button when logged out, Profile dropdown menu when logged in */}
        <div className="flex items-center">
          {!authChecked ? (
            <div className="w-20 h-8" aria-hidden="true" />
          ) : isLoggedIn ? (
            <HeaderProfileMenu
              avatarClassName="bg-brand-800 text-white"
              onLoggedOut={() => setIsLoggedIn(false)}
            />
          ) : (
            <Link href="/login">
              <Button variant="primary" size="sm" className="text-xs font-semibold px-4">
                <LogIn className="w-3.5 h-3.5 mr-1.5" />
                Login
              </Button>
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
