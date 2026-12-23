import { extractBusinessAccount } from './utils';

export type PortalKey = 'SUPER_ADMIN' | 'INDIVIDUAL' | 'TRAVEL_AGENCY' | 'CORPORATE';

export function resolveUserPortal(userProfile: any): PortalKey | null {
  if (!userProfile) return null;
  if (userProfile.role === 'SUPER_ADMIN') {
    return 'SUPER_ADMIN';
  }
  const businessAccount = extractBusinessAccount(userProfile);
  const type = businessAccount?.type || userProfile?.businessAccountType;
  if (type === 'TRAVEL_AGENCY') return 'TRAVEL_AGENCY';
  if (type === 'CORPORATE') return 'CORPORATE';
  return 'INDIVIDUAL';
}

export function getPortalHomePath(portal: PortalKey): string {
  switch (portal) {
    case 'SUPER_ADMIN':
      return '/admin/dashboard';
    case 'TRAVEL_AGENCY':
      return '/agency/dashboard';
    case 'CORPORATE':
      return '/corporate/dashboard';
    case 'INDIVIDUAL':
    default:
      return '/customer/dashboard';
  }
}

export function getPortalRedirectIfUnauthorized(
  userProfile: any,
  expectedPortal: PortalKey,
): string | null {
  const actualPortal = resolveUserPortal(userProfile);
  if (!actualPortal) return '/login';
  if (actualPortal !== expectedPortal) {
    return getPortalHomePath(actualPortal);
  }
  return null;
}
