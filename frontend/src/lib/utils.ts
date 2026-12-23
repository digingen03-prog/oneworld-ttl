import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatCurrency(amount: number | string | null | undefined, currency: string = 'INR'): string {
  const parsed = Number(amount);
  const safeAmount = Number.isFinite(parsed) ? parsed : 0;
  try {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency,
      maximumFractionDigits: 2,
    }).format(safeAmount);
  } catch {
    return `${currency} ${safeAmount.toFixed(2)}`;
  }
}

export function formatDate(dateString: string): string {
  try {
    const d = new Date(dateString);
    return new Intl.DateTimeFormat('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(d);
  } catch {
    return dateString;
  }
}

export function formatTime(dateString: string): string {
  try {
    const d = new Date(dateString);
    return new Intl.DateTimeFormat('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(d);
  } catch {
    return dateString;
  }
}

export function safeArray<T = any>(val: any): T[] {
  if (Array.isArray(val)) return val;
  if (Array.isArray(val?.data)) return val.data;
  return [];
}

export function unwrapData<T = any>(val: any, fallback: T): T {
  if (val === null || val === undefined) return fallback;
  if (Array.isArray(fallback)) {
    return safeArray(val) as unknown as T;
  }
  if (val?.data !== undefined) return val.data;
  return val;
}

export function extractBusinessAccount(profile: any, walletRes?: any): any {
  const me: any = unwrapData<any>(profile, null);
  const w: any = unwrapData<any>(walletRes, null);

  if (me?.businessAccount) return me.businessAccount;
  if (me?.customer?.memberships?.[0]?.businessAccount) {
    return me.customer.memberships[0].businessAccount;
  }
  if (w?.businessAccount) return w.businessAccount;
  if (w?.businessAccountId) {
    return {
      id: w.businessAccountId,
      name: w.businessAccountName,
      type: w.businessAccountType,
      markupPercentage: w.markupPercentage,
      wallet: w.wallet || null,
    };
  }
  return null;
}

export function extractWalletBalances(walletRes: any, businessAccount?: any): {
  availableBalance: number;
  reservedBalance: number;
  currency: string;
} {
  const w: any = unwrapData<any>(walletRes, null);
  const innerWallet: any = w?.wallet ?? w ?? businessAccount?.wallet ?? null;

  return {
    availableBalance: Number(
      innerWallet?.availableBalance ??
        innerWallet?.balance ??
        businessAccount?.wallet?.availableBalance ??
        businessAccount?.wallet?.balance ??
        0,
    ),
    reservedBalance: Number(
      innerWallet?.reservedBalance ??
        businessAccount?.wallet?.reservedBalance ??
        0,
    ),
    currency:
      innerWallet?.currency ??
      businessAccount?.wallet?.currency ??
      businessAccount?.defaultCurrency ??
      'INR',
  };
}
