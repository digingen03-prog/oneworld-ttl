import { apiClient } from './api-client';

export function isEticketReady(booking: any): boolean {
  if (!booking) return false;
  if (booking.status !== 'TICKETED') return false;
  if (!booking.tboPnr) return false;
  if (typeof booking.hasIssuedTickets === 'boolean') {
    return booking.hasIssuedTickets;
  }
  return (
    Array.isArray(booking.tickets) &&
    booking.tickets.some((t: any) => t.status === 'ISSUED' && Boolean(t.ticketNumber))
  );
}

/**
 * Download a branded E-Ticket PDF securely using authenticated API bearer credentials.
 * Only works on backend-verified TICKETED bookings; parses binary blob errors cleanly.
 */
export async function downloadBookingEticketPdf(bookingReference: string): Promise<string> {
  const token =
    typeof window !== 'undefined'
      ? window.localStorage.getItem('oneworld_access_token')
      : null;
  const baseUrl =
    process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1';

  const res = await fetch(
    `${baseUrl}/bookings/${encodeURIComponent(bookingReference)}/eticket-pdf`,
    {
      method: 'GET',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      credentials: 'include',
    },
  );

  if (!res.ok) {
    let message = `Unable to download E-Ticket PDF (HTTP ${res.status}).`;
    try {
      const json = await res.json();
      if (json?.message) {
        message = Array.isArray(json.message) ? json.message.join(', ') : json.message;
      }
    } catch {
      // fall back to generic status message
    }
    throw new Error(message);
  }

  const blob = await res.blob();
  const disposition = res.headers.get('content-disposition') || '';
  const match = disposition.match(/filename="?([^"]+)"?/i);
  const filename = match?.[1] || `ONEWORLD-ETICKET-${bookingReference}.pdf`;

  const objectUrl = window.URL.createObjectURL(blob);
  try {
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  } finally {
    window.setTimeout(() => window.URL.revokeObjectURL(objectUrl), 1500);
  }

  return filename;
}

export async function fetchAuthorizedLogoObjectUrl(logoUrl: string): Promise<string> {
  const cleanPath = logoUrl.startsWith('/api/v1')
    ? logoUrl.replace(/^\/api\/v1/, '')
    : logoUrl;
  const blob: any = await apiClient.get(cleanPath, { responseType: 'blob' });
  return window.URL.createObjectURL(blob);
}
