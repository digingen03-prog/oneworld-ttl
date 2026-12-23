'use client';

import React, { useEffect } from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('Frontend runtime boundary caught error:', error);
  }, [error]);

  return (
    <div className="min-h-[60vh] flex flex-col items-center justify-center p-6 text-center">
      <div className="w-14 h-14 rounded-2xl bg-red-50 text-red-600 flex items-center justify-center mb-4">
        <AlertCircle className="w-8 h-8" />
      </div>
      <h2 className="text-xl font-bold text-slate-900">Flight Service Interruption</h2>
      <p className="text-sm text-slate-500 max-w-md mt-2 mb-6">
        An unexpected error occurred while communicating with the flight or wallet engine.
      </p>
      <Button onClick={() => reset()} variant="outline" size="md">
        <RefreshCw className="w-4 h-4 mr-2" />
        Retry Operation
      </Button>
    </div>
  );
}
