import { CabinClass, TripType } from './enums.js';

export interface FlightSearchParams {
  tripType: TripType;
  origin: string;
  destination: string;
  departureDate: string; // YYYY-MM-DD
  returnDate?: string | null;
  adults: number;
  children: number;
  infants: number;
  cabinClass: CabinClass;
}

export interface FlightSegmentDTO {
  tripIndicator?: 1 | 2;
  airlineCode: string;
  airlineName: string;
  flightNumber: string;
  craft?: string;
  originAirport: string;
  destinationAirport: string;
  departureTime: string; // ISO
  arrivalTime: string;   // ISO
  durationMinutes: number;
  stops: number;
  cabinClass: CabinClass;
  baggageAllowance?: string;
}

export interface FlightFareBreakdownDTO {
  providerBaseFare: number;
  taxes: number;
  providerCharges: number;
  platformMarkup: number;
  totalSellingPrice: number;
  currency: string;
}

export interface FlightOfferDTO {
  resultIndex: string;
  traceId: string;
  isLcc: boolean;
  segments: FlightSegmentDTO[];
  fare: FlightFareBreakdownDTO;
  refundable: boolean;
  validatingAirline: string;
}
