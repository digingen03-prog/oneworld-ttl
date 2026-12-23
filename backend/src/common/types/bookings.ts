import { BookingStatus, PassengerType, SSRType } from './enums.js';
import { FlightSegmentDTO } from './flights.js';

export interface PassengerDTO {
  id?: string;
  type: PassengerType;
  title: string;
  firstName: string;
  lastName: string;
  gender: string;
  dateOfBirth: string; // YYYY-MM-DD
  associatedAdultIndex?: number;
  isLead?: boolean;
  email?: string;
  contactNumber?: string;
  passportNumber?: string;
  passportExpiry?: string;
  passportIssueCountry?: string;
}

export interface BookingContactDTO {
  email: string;
  countryCode: string;
  phone: string;
}

export interface BookingSSRDTO {
  id?: string;
  passengerIndex: number;
  segmentIndex: number;
  type: SSRType;
  code: string;
  description: string;
  price: number;
}

export interface BookingDTO {
  id: string;
  bookingReference: string;
  customerId: string;
  businessAccountId?: string | null;
  status: BookingStatus;
  isLcc: boolean;
  origin: string;
  destination: string;
  departureDate: string;
  returnDate?: string | null;
  totalProviderFare: number;
  totalTax: number;
  totalMarkup: number;
  totalSellingPrice: number;
  currency: string;
  tboTraceId: string;
  tboPnr?: string | null;
  tboBookingId?: string | null;
  tboReturnPnr?: string | null;
  tboReturnBookingId?: string | null;
  segments: FlightSegmentDTO[];
  passengers: PassengerDTO[];
  createdAt: string;
  updatedAt: string;
}
