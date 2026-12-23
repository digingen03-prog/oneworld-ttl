/**
 * Flight Search Airport Validation & Normalization Engine
 * ONE WORLD TOURS AND TRAVEL
 */

export interface AirportValidationResult {
  isValid: boolean;
  error?: string;
  normalizedOrigin?: string;
  normalizedDestination?: string;
}

export interface AirportInitializationResult {
  origin: string;
  destination: string;
  warning?: string;
}

/**
 * Normalizes airport code by trimming whitespace and converting to uppercase
 */
export function normalizeAirportCode(code: string | null | undefined): string {
  if (!code) return '';
  return code.trim().toUpperCase();
}

/**
 * Validates origin and destination airports for flight search
 */
export function validateFlightSearchAirports(
  origin: string | null | undefined,
  destination: string | null | undefined,
): AirportValidationResult {
  const normOrigin = normalizeAirportCode(origin);
  const normDest = normalizeAirportCode(destination);

  // 1. Origin Required
  if (!normOrigin) {
    return {
      isValid: false,
      error: 'Origin airport is required',
    };
  }

  // 2. Destination Required
  if (!normDest) {
    return {
      isValid: false,
      error: 'Destination airport is required',
    };
  }

  // 3. 3-letter IATA format
  if (normOrigin.length !== 3) {
    return {
      isValid: false,
      error: 'Origin must be a 3-letter IATA airport code',
    };
  }

  if (normDest.length !== 3) {
    return {
      isValid: false,
      error: 'Destination must be a 3-letter IATA airport code',
    };
  }

  // 4. Origin and Destination must not be the same
  if (normOrigin === normDest) {
    return {
      isValid: false,
      error: 'Origin and destination airport cannot be the same',
      normalizedOrigin: normOrigin,
      normalizedDestination: normDest,
    };
  }

  return {
    isValid: true,
    normalizedOrigin: normOrigin,
    normalizedDestination: normDest,
  };
}

/**
 * Resolves airport conflict when a user changes one field to match the other.
 * If origin is changed to match destination, clears destination or provides validation warning.
 */
export function resolveAirportConflict(
  newOrigin: string,
  newDestination: string,
  changedField: 'origin' | 'destination',
): {
  origin: string;
  destination: string;
  error?: string;
} {
  const normOrigin = normalizeAirportCode(newOrigin);
  const normDest = normalizeAirportCode(newDestination);

  if (normOrigin && normDest && normOrigin === normDest) {
    if (changedField === 'origin') {
      return {
        origin: normOrigin,
        destination: '', // Clear conflicting destination
        error: 'Destination airport was cleared because it cannot match origin',
      };
    } else {
      return {
        origin: normOrigin,
        destination: '', // Clear conflicting destination
        error: 'Destination cannot be the same as origin airport',
      };
    }
  }

  return {
    origin: normOrigin,
    destination: normDest,
  };
}

/**
 * Initializes origin and destination independently from URL query parameters.
 * Prevents identical airports from being loaded simultaneously.
 */
export function initializeAirportsFromParams(
  originParam: string | null | undefined,
  destParam: string | null | undefined,
): AirportInitializationResult {
  const normOrigin = normalizeAirportCode(originParam);
  const normDest = normalizeAirportCode(destParam);

  if (normOrigin && normDest && normOrigin === normDest) {
    return {
      origin: normOrigin,
      destination: '',
      warning: 'Destination airport was cleared because origin and destination cannot be the same',
    };
  }

  return {
    origin: normOrigin,
    destination: normDest,
  };
}
