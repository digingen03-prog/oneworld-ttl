'use client';

import React, { useState } from 'react';
import { Download, Loader2, Clock } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { downloadBookingEticketPdf, isEticketReady } from '@/lib/eticket-download';

interface DownloadEticketButtonProps {
  booking: any;
  size?: 'sm' | 'md' | 'lg';
  variant?: 'primary' | 'outline' | 'ghost';
  className?: string;
  showPendingBadge?: boolean;
  iconOnly?: boolean;
  onError?: (message: string) => void;
}

export function DownloadEticketButton({
  booking,
  size = 'sm',
  variant = 'outline',
  className = '',
  showPendingBadge = true,
  iconOnly = false,
  onError,
}: DownloadEticketButtonProps) {
  const [downloading, setDownloading] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const ready = isEticketReady(booking);
  const bookingReference = booking?.bookingReference;

  if (!ready || !bookingReference) {
    if (!showPendingBadge) return null;
    return (
      <span
        className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-medium text-amber-800"
        title={`Current status: ${booking?.status || 'PENDING'}. E-Ticket PDF is only generated once confirmed and ticketed.`}
      >
        <Clock className="w-3 h-3 shrink-0" />
        E-Ticket Pending ({booking?.status || 'PENDING'})
      </span>
    );
  }

  const handleDownload = async () => {
    setLocalError(null);
    setDownloading(true);
    try {
      await downloadBookingEticketPdf(bookingReference);
    } catch (err: any) {
      const msg = err?.message || 'Unable to download E-Ticket PDF.';
      setLocalError(msg);
      if (onError) onError(msg);
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="inline-flex flex-col items-end gap-1">
      <Button
        type="button"
        variant={variant}
        size={size}
        onClick={handleDownload}
        disabled={downloading}
        title={downloading ? 'Generating E-Ticket PDF...' : 'Download E-Ticket PDF'}
        aria-label={downloading ? 'Generating E-Ticket PDF' : 'Download E-Ticket PDF'}
        className={
          iconOnly
            ? `w-7 h-7 p-0 inline-flex items-center justify-center ${className}`.trim()
            : className
        }
      >
        {downloading ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
        ) : (
          <Download className="w-3.5 h-3.5 shrink-0" />
        )}
        {!iconOnly && <span>{downloading ? 'Generating PDF...' : 'Download E-Ticket PDF'}</span>}
      </Button>
      {localError && !iconOnly && (
        <span className="text-[10px] text-rose-600 font-medium">{localError}</span>
      )}
    </div>
  );
}
