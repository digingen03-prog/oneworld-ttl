export interface TboConfig {
  authUrl: string;
  airUrl: string;
  clientId: string;
  userName: string;
  password?: string;
  endUserIp: string;
  agencyCode: string;
  environment: 'STAGING' | 'PRODUCTION';
  liveTicketingEnabled: boolean;
  searchTimeoutMs: number;
  fareQuoteTimeoutMs: number;
  authTimeoutMs: number;
}

export interface TboStatusLabels {
  environmentLabel: 'Staging / Certification' | 'Production Environment';
  ticketingLabel: 'Live Ticketing Enabled' | 'Live Ticketing Disabled';
  modeLabel: string;
}

export function getTboStatusLabels(
  config: Pick<TboConfig, 'environment' | 'liveTicketingEnabled'>,
): TboStatusLabels {
  const environmentLabel: TboStatusLabels['environmentLabel'] =
    config.environment === 'PRODUCTION'
      ? 'Production Environment'
      : 'Staging / Certification';
  const ticketingLabel: TboStatusLabels['ticketingLabel'] = config.liveTicketingEnabled
    ? 'Live Ticketing Enabled'
    : 'Live Ticketing Disabled';

  const modeLabel =
    config.environment === 'PRODUCTION'
      ? config.liveTicketingEnabled
        ? 'PRODUCTION ENVIRONMENT | LIVE TICKETING ENABLED'
        : 'PRODUCTION ENVIRONMENT | LIVE TICKETING DISABLED'
      : `${environmentLabel} | ${ticketingLabel}`;

  return {
    environmentLabel,
    ticketingLabel,
    modeLabel,
  };
}

const PLACEHOLDER_MARKERS = ['YOUR_TBO_', 'PLACEHOLDER', 'CHANGE_ME', 'EXAMPLE'];

function isPlaceholder(value?: string): boolean {
  if (!value || !value.trim()) return true;
  const upper = value.trim().toUpperCase();
  return PLACEHOLDER_MARKERS.some((marker) => upper.includes(marker));
}

export const getTboConfig = (): TboConfig => {
  const liveTicketingEnabled = process.env.TBO_LIVE_TICKETING_ENABLED === 'true';
  const rawEnv = (process.env.TBO_ENVIRONMENT || '').toUpperCase();
  const environment: 'STAGING' | 'PRODUCTION' =
    rawEnv === 'PRODUCTION' || (liveTicketingEnabled && process.env.NODE_ENV === 'production')
      ? 'PRODUCTION'
      : 'STAGING';

  return {
    authUrl:
      process.env.TBO_AUTH_URL ||
      'http://sharedapi.tektravels.com/SharedData.svc/rest/Authenticate',
    airUrl:
      process.env.TBO_AIR_URL ||
      'http://api.tektravels.com/BookingEngineService_Air/AirService.svc/rest/',
    clientId: process.env.TBO_CLIENT_ID || 'ApiIntegrationNew',
    userName: process.env.TBO_USER_NAME || 'OneworldMaa',
    password: process.env.TBO_PASSWORD || '',
    endUserIp: process.env.TBO_END_USER_IP || '127.0.0.1',
    agencyCode: process.env.TBO_AGENCY_CODE || 'MAAO712',
    environment,
    liveTicketingEnabled,
    searchTimeoutMs: parseInt(process.env.TBO_SEARCH_TIMEOUT_MS || '45000', 10),
    fareQuoteTimeoutMs: parseInt(process.env.TBO_FARE_QUOTE_TIMEOUT_MS || '25000', 10),
    authTimeoutMs: parseInt(process.env.TBO_AUTH_TIMEOUT_MS || '10000', 10),
  };
};

/**
 * Validate required TBO configuration at startup when live ticketing is enabled.
 * Prevents misconfigured production deployments from attempting live ticketing.
 */
export function validateTboStartupConfig(config: TboConfig): {
  valid: boolean;
  errors: string[];
  warnings: string[];
} {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (config.liveTicketingEnabled) {
    if (!config.authUrl || !/^https?:\/\//i.test(config.authUrl)) {
      errors.push('TBO_AUTH_URL must be a valid HTTP(S) URL when TBO_LIVE_TICKETING_ENABLED=true.');
    }
    if (!config.airUrl || !/^https?:\/\//i.test(config.airUrl)) {
      errors.push('TBO_AIR_URL must be a valid HTTP(S) URL when TBO_LIVE_TICKETING_ENABLED=true.');
    }
    if (process.env.NODE_ENV === 'production') {
      if (config.authUrl && !/^https:\/\//i.test(config.authUrl)) {
        errors.push('TBO_AUTH_URL must use HTTPS in production when live ticketing is enabled.');
      }
      if (config.airUrl && !/^https:\/\//i.test(config.airUrl)) {
        errors.push('TBO_AIR_URL must use HTTPS in production when live ticketing is enabled.');
      }
      if (/tektravels\.com\/SharedData\.svc/i.test(config.authUrl) && !/^https:\/\//i.test(config.authUrl)) {
        errors.push('Staging HTTP TBO endpoint fallback is not allowed in production.');
      }
    }
    if (isPlaceholder(config.clientId)) {
      errors.push('TBO_CLIENT_ID is missing or placeholder while TBO_LIVE_TICKETING_ENABLED=true.');
    }
    if (isPlaceholder(config.userName)) {
      errors.push('TBO_USER_NAME is missing or placeholder while TBO_LIVE_TICKETING_ENABLED=true.');
    }
    if (isPlaceholder(config.password)) {
      errors.push('TBO_PASSWORD is required and cannot be placeholder when TBO_LIVE_TICKETING_ENABLED=true.');
    }
    if (!config.endUserIp || config.endUserIp === '0.0.0.0') {
      errors.push('TBO_END_USER_IP must be configured when TBO_LIVE_TICKETING_ENABLED=true.');
    }
    if (
      process.env.NODE_ENV === 'production' &&
      (config.endUserIp === '127.0.0.1' || config.endUserIp.toLowerCase() === 'localhost' || config.endUserIp === '::1')
    ) {
      errors.push('TBO_END_USER_IP cannot be localhost/127.0.0.1 in production mode; configure whitelisted static egress IP.');
    }
  } else if (process.env.NODE_ENV === 'production') {
    warnings.push(
      'TBO_LIVE_TICKETING_ENABLED is false in production; bookings will remain in PENDING_VERIFICATION until enabled.',
    );
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  };
}
