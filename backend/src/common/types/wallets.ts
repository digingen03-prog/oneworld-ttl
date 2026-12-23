import { ProviderTopupStatus, WalletReservationStatus, WalletTransactionType } from './enums.js';

export interface ProviderWalletDTO {
  id: string;
  providerName: string;
  currency: string;
  verifiedBalance: number;
  unallocatedBalance: number;
  updatedAt: string;
}

export interface ProviderTopupDTO {
  id: string;
  amount: number;
  currency: string;
  providerReference: string;
  bankReference: string;
  status: ProviderTopupStatus;
  proofFileUrl?: string;
  recordedByUserId: string;
  verifiedByUserId?: string;
  createdAt: string;
  verifiedAt?: string;
}

export interface BusinessWalletDTO {
  id: string;
  businessAccountId: string;
  currency: string;
  availableBalance: number;
  reservedBalance: number;
  updatedAt: string;
}

export interface WalletTransactionDTO {
  id: string;
  businessWalletId: string;
  type: WalletTransactionType;
  amount: number;
  balanceAfter: number;
  reference: string;
  bookingId?: string;
  createdAt: string;
}

export interface WalletReservationDTO {
  id: string;
  businessWalletId: string;
  bookingId: string;
  amount: number;
  status: WalletReservationStatus;
  createdAt: string;
}
