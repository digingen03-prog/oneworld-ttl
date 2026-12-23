'use client';

import React, { useEffect, useState, useRef } from 'react';
import Link from 'next/link';
import { Bell, CheckCheck, AlertTriangle, CheckCircle2, Info } from 'lucide-react';
import { apiClient } from '@/lib/api-client';

interface NotificationItem {
  id: string;
  bookingId?: string | null;
  category?: string | null;
  title: string;
  message: string;
  type: string;
  isRead: boolean;
  metadata?: {
    bookingReference?: string;
    statusLabel?: string;
    requiredAction?: string | null;
  } | null;
  createdAt: string;
}

export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);
  const [markingId, setMarkingId] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const fetchNotifications = async () => {
    setLoading(true);
    try {
      const res: any = await apiClient.get('/notifications?limit=20');
      const data = res?.data || res;
      setItems(Array.isArray(data?.items) ? data.items : []);
      setUnreadCount(Number(data?.unreadCount || 0));
    } catch {
      // non-blocking
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchNotifications();
  }, []);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const handleMarkRead = async (id: string) => {
    if (markingId) return;
    setMarkingId(id);
    try {
      await apiClient.patch(`/notifications/${id}/read`);
      setItems((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
      setUnreadCount((c) => Math.max(0, c - 1));
    } catch {
      // ignore
    } finally {
      setMarkingId(null);
    }
  };

  const handleMarkAllRead = async () => {
    if (markingAll) return;
    setMarkingAll(true);
    try {
      await apiClient.post('/notifications/read-all');
      setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnreadCount(0);
    } catch {
      // ignore
    } finally {
      setMarkingAll(false);
    }
  };

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) fetchNotifications();
        }}
        className="relative p-2 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition-colors"
        aria-label="Booking notifications"
      >
        <Bell className="w-4 h-4" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="fixed sm:absolute right-4 sm:right-0 top-16 sm:top-auto sm:mt-2 w-[calc(100vw-2rem)] sm:w-96 max-w-96 bg-white rounded-xl shadow-xl border border-slate-200 z-50 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2 bg-slate-50">
            <div>
              <h4 className="text-xs font-bold text-slate-900">Booking Alerts &amp; Updates</h4>
              <p className="text-[11px] text-slate-500">{unreadCount} unread</p>
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                disabled={markingAll}
                onClick={handleMarkAllRead}
                className="text-[11px] font-semibold text-brand-700 hover:text-brand-900 flex items-center gap-1 whitespace-nowrap disabled:opacity-50"
              >
                <CheckCheck className="w-3.5 h-3.5 shrink-0" />
                {markingAll ? 'Updating...' : 'Mark all read'}
              </button>
            )}
          </div>

          <div className="max-h-96 overflow-y-auto divide-y divide-slate-100">
            {loading && items.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">Loading notifications...</div>
            ) : items.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">
                No booking notifications yet.
              </div>
            ) : (
              items.map((item) => {
                const ref = item.metadata?.bookingReference;
                const Icon =
                  item.type === 'ALERT' || item.type === 'WARNING'
                    ? AlertTriangle
                    : item.type === 'SUCCESS'
                      ? CheckCircle2
                      : Info;
                const iconColor =
                  item.type === 'ALERT'
                    ? 'text-rose-600'
                    : item.type === 'WARNING'
                      ? 'text-amber-600'
                      : item.type === 'SUCCESS'
                        ? 'text-emerald-600'
                        : 'text-brand-600';

                return (
                  <div
                    key={item.id}
                    className={`p-3.5 text-xs transition-colors ${
                      item.isRead ? 'bg-white' : 'bg-slate-50/90'
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      <Icon className={`w-4 h-4 shrink-0 mt-0.5 ${iconColor}`} />
                      <div className="flex-1 min-w-0 space-y-1">
                        <div className="flex items-start justify-between gap-2">
                          <p className="font-bold text-slate-900 leading-snug">{item.title}</p>
                          {!item.isRead && (
                            <button
                              type="button"
                              disabled={markingId === item.id}
                              onClick={() => handleMarkRead(item.id)}
                              className="text-[10px] font-semibold text-slate-500 hover:text-slate-900 shrink-0 disabled:opacity-50"
                            >
                              {markingId === item.id ? '...' : 'Read'}
                            </button>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-600 whitespace-pre-line line-clamp-4">
                          {item.message}
                        </p>
                        <div className="flex items-center justify-between pt-1">
                          <span className="text-[10px] text-slate-400">
                            {new Date(item.createdAt).toLocaleString()}
                          </span>
                          {ref && (
                            <Link
                              href={`/bookings/${encodeURIComponent(ref)}`}
                              onClick={() => setOpen(false)}
                              className="text-[11px] font-bold text-brand-700 hover:underline"
                            >
                              Manage Booking
                            </Link>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
