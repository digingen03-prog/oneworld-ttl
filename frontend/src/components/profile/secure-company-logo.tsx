'use client';

import React, { useEffect, useState } from 'react';
import { Building2 } from 'lucide-react';
import { fetchAuthorizedLogoObjectUrl } from '@/lib/eticket-download';

interface SecureCompanyLogoProps {
  logoUrl?: string | null;
  previewUrl?: string | null;
  companyName?: string | null;
  sizeClass?: string;
}

export function SecureCompanyLogo({
  logoUrl,
  previewUrl,
  companyName,
  sizeClass = 'w-24 h-20',
}: SecureCompanyLogoProps) {
  const [resolvedUrl, setResolvedUrl] = useState<string | null>(previewUrl || null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
    if (previewUrl) {
      setResolvedUrl(previewUrl);
      return;
    }
    if (!logoUrl) {
      setResolvedUrl(null);
      return;
    }

    let cancelled = false;
    let createdUrl: string | null = null;

    fetchAuthorizedLogoObjectUrl(logoUrl)
      .then((objUrl) => {
        if (cancelled) {
          window.URL.revokeObjectURL(objUrl);
          return;
        }
        createdUrl = objUrl;
        setResolvedUrl(objUrl);
      })
      .catch(() => {
        if (!cancelled) {
          setFailed(true);
          setResolvedUrl(null);
        }
      });

    return () => {
      cancelled = true;
      if (createdUrl) {
        window.URL.revokeObjectURL(createdUrl);
      }
    };
  }, [logoUrl, previewUrl]);

  const initials = (companyName || '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('');

  return (
    <div
      className={`${sizeClass} rounded-xl border border-slate-200 bg-white flex items-center justify-center p-2 overflow-hidden shrink-0 shadow-xs`}
    >
      {resolvedUrl && !failed ? (
        <img
          src={resolvedUrl}
          alt={companyName ? `${companyName} Logo` : 'Company Logo'}
          className="max-w-full max-h-full object-contain"
          onError={() => setFailed(true)}
        />
      ) : initials ? (
        <span className="text-sm font-black tracking-wide text-slate-600">{initials}</span>
      ) : (
        <Building2 className="w-6 h-6 text-slate-400" />
      )}
    </div>
  );
}
