const TAB_ID_KEY = 'oneworld_tab_id';
const ACTIVE_TABS_KEY = 'oneworld_active_tabs';
const PENDING_CLOSE_KEY = 'oneworld_pending_close';
const ACCESS_TOKEN_KEY = 'oneworld_access_token';
const REFRESH_TOKEN_KEY = 'oneworld_refresh_token';
const USER_KEY = 'oneworld_user';

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1';

let initializedTabId: string | null = null;
let sessionChecked = false;

interface PendingClosePayload {
  tabId: string;
  closedAt: number;
  refreshToken?: string | null;
}

function safeParseJson<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function generateTabId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `tab-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function revokeRefreshTokenInBackground(refreshToken: string | null | undefined): void {
  if (!refreshToken || typeof fetch === 'undefined') return;
  try {
    void fetch(`${API_BASE_URL}/auth/logout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
      keepalive: true,
    }).catch(() => null);
  } catch {
    // non-blocking
  }
}

export function clearStoredAuthSession(revokeToken = false): void {
  if (typeof window === 'undefined') return;
  const refreshToken = localStorage.getItem(REFRESH_TOKEN_KEY);
  localStorage.removeItem(ACCESS_TOKEN_KEY);
  localStorage.removeItem(REFRESH_TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
  localStorage.removeItem(PENDING_CLOSE_KEY);
  if (revokeToken && refreshToken) {
    revokeRefreshTokenInBackground(refreshToken);
  }
  window.dispatchEvent(new Event('oneworld-auth-changed'));
}

/**
 * Ensures that if all previous tabs were closed, any leftover localStorage session
 * is cleared on new tab boot; while page refreshes in the same tab or opening a
 * second tab while another tab is still open preserve the active session.
 */
export function ensureTabSessionIntegrity(): string | null {
  if (typeof window === 'undefined') return null;
  if (sessionChecked && initializedTabId) return initializedTabId;

  let myTabId = sessionStorage.getItem(TAB_ID_KEY);
  const activeTabs = safeParseJson<Record<string, number>>(
    localStorage.getItem(ACTIVE_TABS_KEY),
    {},
  );
  const pendingClose = safeParseJson<PendingClosePayload | null>(
    localStorage.getItem(PENDING_CLOSE_KEY),
    null,
  );
  const hasToken = Boolean(localStorage.getItem(ACCESS_TOKEN_KEY));

  if (pendingClose) {
    if (myTabId && pendingClose.tabId === myTabId) {
      // Same tab refreshed/reloaded: keep session alive.
      localStorage.removeItem(PENDING_CLOSE_KEY);
    } else if (Object.keys(activeTabs).length === 0) {
      // Last open tab was closed and a brand-new tab was opened: close session.
      const staleRefreshToken = pendingClose.refreshToken || localStorage.getItem(REFRESH_TOKEN_KEY);
      clearStoredAuthSession(false);
      localStorage.removeItem(ACTIVE_TABS_KEY);
      revokeRefreshTokenInBackground(staleRefreshToken);
    } else {
      localStorage.removeItem(PENDING_CLOSE_KEY);
    }
  } else if (hasToken && !myTabId && Object.keys(activeTabs).length === 0) {
    // No active tabs exist (e.g., browser closed unexpectedly) -> clear leftover session.
    clearStoredAuthSession(true);
    localStorage.removeItem(ACTIVE_TABS_KEY);
  }

  if (!myTabId) {
    myTabId = generateTabId();
    sessionStorage.setItem(TAB_ID_KEY, myTabId);
  }

  const updatedTabs = safeParseJson<Record<string, number>>(
    localStorage.getItem(ACTIVE_TABS_KEY),
    {},
  );
  updatedTabs[myTabId] = Date.now();
  localStorage.setItem(ACTIVE_TABS_KEY, JSON.stringify(updatedTabs));

  initializedTabId = myTabId;
  sessionChecked = true;
  return myTabId;
}

export function markTabClosing(tabId: string): void {
  if (typeof window === 'undefined') return;
  const activeTabs = safeParseJson<Record<string, number>>(
    localStorage.getItem(ACTIVE_TABS_KEY),
    {},
  );
  delete activeTabs[tabId];
  localStorage.setItem(ACTIVE_TABS_KEY, JSON.stringify(activeTabs));

  if (Object.keys(activeTabs).length === 0 && localStorage.getItem(ACCESS_TOKEN_KEY)) {
    const payload: PendingClosePayload = {
      tabId,
      closedAt: Date.now(),
      refreshToken: localStorage.getItem(REFRESH_TOKEN_KEY),
    };
    localStorage.setItem(PENDING_CLOSE_KEY, JSON.stringify(payload));
  }
}

export function markTabActive(tabId: string): void {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(PENDING_CLOSE_KEY);
  const activeTabs = safeParseJson<Record<string, number>>(
    localStorage.getItem(ACTIVE_TABS_KEY),
    {},
  );
  activeTabs[tabId] = Date.now();
  localStorage.setItem(ACTIVE_TABS_KEY, JSON.stringify(activeTabs));
}

export function getStoredUser(): any | null {
  if (typeof window === 'undefined') return null;
  return safeParseJson<any | null>(localStorage.getItem(USER_KEY), null);
}

export function resolveDashboardRoute(user?: any | null): string {
  const target = user ?? getStoredUser();
  const role = target?.role;
  const accountType =
    target?.businessAccountType ||
    target?.customer?.memberships?.[0]?.businessAccount?.type;

  if (role === 'SUPER_ADMIN') return '/admin/dashboard';
  if (accountType === 'TRAVEL_AGENCY') return '/agency/dashboard';
  if (accountType === 'CORPORATE') return '/corporate/dashboard';
  return '/customer/dashboard';
}

export function isSessionAuthenticated(): boolean {
  if (typeof window === 'undefined') return false;
  ensureTabSessionIntegrity();
  return Boolean(localStorage.getItem(ACCESS_TOKEN_KEY));
}
