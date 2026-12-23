import axios, { AxiosError } from 'axios';
import { ApiErrorResponse } from '@/types';

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1';

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 35000,
});

apiClient.interceptors.request.use(
  (config) => {
    if (typeof window !== 'undefined') {
      const token = localStorage.getItem('oneworld_access_token');
      if (token && config.headers) {
        config.headers.Authorization = `Bearer ${token}`;
      }
    }
    return config;
  },
  (error) => Promise.reject(error),
);

let refreshPromise: Promise<string | null> | null = null;

async function attemptSilentRefresh(): Promise<string | null> {
  if (typeof window === 'undefined') return null;
  const refreshToken = localStorage.getItem('oneworld_refresh_token');
  if (!refreshToken) return null;

  if (!refreshPromise) {
    refreshPromise = axios
      .post(`${API_BASE_URL}/auth/refresh`, { refreshToken })
      .then((res) => {
        const payload = (res.data as any)?.data || res.data;
        if (payload?.accessToken) {
          localStorage.setItem('oneworld_access_token', payload.accessToken);
          if (payload.refreshToken) {
            localStorage.setItem('oneworld_refresh_token', payload.refreshToken);
          }
          return payload.accessToken as string;
        }
        return null;
      })
      .catch(() => null)
      .finally(() => {
        refreshPromise = null;
      });
  }

  return refreshPromise;
}

apiClient.interceptors.response.use(
  (response) => response.data,
  async (error: AxiosError<ApiErrorResponse>) => {
    if (
      axios.isCancel(error) ||
      error.code === 'ERR_CANCELED' ||
      error.name === 'CanceledError' ||
      error.name === 'AbortError'
    ) {
      return Promise.reject(error);
    }

    const originalConfig = error.config as (typeof error.config & { _retry?: boolean }) | undefined;

    if (
      typeof window !== 'undefined' &&
      error.response?.status === 401 &&
      originalConfig &&
      !originalConfig._retry &&
      !String(originalConfig.url || '').includes('/auth/refresh') &&
      !String(originalConfig.url || '').includes('/auth/login')
    ) {
      originalConfig._retry = true;
      const newAccessToken = await attemptSilentRefresh();
      if (newAccessToken) {
        originalConfig.headers = originalConfig.headers || ({} as any);
        (originalConfig.headers as any).Authorization = `Bearer ${newAccessToken}`;
        return apiClient(originalConfig);
      }
    }

    if (typeof window !== 'undefined') {
      if (error.response?.status === 401) {
        localStorage.removeItem('oneworld_access_token');
        localStorage.removeItem('oneworld_refresh_token');
        localStorage.removeItem('oneworld_user');
        window.dispatchEvent(new Event('oneworld-auth-changed'));

        const currentPath = window.location.pathname;
        if (
          !currentPath.startsWith('/login') &&
          !currentPath.startsWith('/register') &&
          currentPath !== '/'
        ) {
          window.location.href = `/login?redirect=${encodeURIComponent(currentPath)}`;
        }
      }
    }

    const errorPayload = error.response?.data as any;
    let message = errorPayload?.message;
    const rawDetails = errorPayload?.error?.details || errorPayload?.details;
    if (Array.isArray(rawDetails) && rawDetails.length > 0) {
      const detailStr = rawDetails
        .map((d: any) => (d.field ? `${d.field}: ${d.message}` : d.message || JSON.stringify(d)))
        .join('; ');
      message = `${message || 'Validation failed'} (${detailStr})`;
    } else if (!message) {
      message = (error.code === 'ERR_NETWORK' || error.message?.includes('Network Error'))
        ? 'Server connection error. Please verify the backend service is active on port 4000.'
        : error.message || 'An unexpected error occurred';
    }

    return Promise.reject(new Error(message));
  },
);
