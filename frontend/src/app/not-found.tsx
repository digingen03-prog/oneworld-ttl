import React from 'react';
import Link from 'next/link';
import { Compass, ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';

export default function NotFound() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-6 text-center bg-slate-50">
      <div className="w-16 h-16 rounded-2xl bg-brand-50 text-brand-700 flex items-center justify-center mb-6">
        <Compass className="w-8 h-8" />
      </div>
      <h1 className="text-4xl font-extrabold text-slate-900 tracking-tight">404</h1>
      <h2 className="text-xl font-bold text-slate-800 mt-2">Flight Path Not Found</h2>
      <p className="text-sm text-slate-500 max-w-sm mt-2 mb-8">
        The destination, booking, or administrative view you requested does not exist or has moved.
      </p>
      <Link href="/">
        <Button variant="primary" size="md">
          <ArrowLeft className="w-4 h-4 mr-2" />
          Return to Flight Search
        </Button>
      </Link>
    </div>
  );
}
