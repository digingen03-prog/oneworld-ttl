import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import axios, { AxiosInstance } from 'axios';
import { randomUUID } from 'crypto';
import { getTboConfig, getTboStatusLabels, TboConfig, validateTboStartupConfig } from './tbo.config';
import { TboLoggerService, TboLogEntry } from './tbo-logger.service';

export interface TboPassengerRequest {
  title: string;
  firstName: string;
  lastName: string;
  paxType: 1 | 2 | 3; // 1 = Adult, 2 = Child, 3 = Infant
  gender: 1 | 2;     // 1 = Male, 2 = Female
  dateOfBirth?: string; // YYYY-MM-DDT00:00:00
  passportNo?: string;
  passportExpiry?: string;
  addressLine1: string;
  city: string;
  countryCode: string;
  countryName: string;
  nationality: string;
  contactNo?: string;
  email?: string;
  isLeadPax?: boolean;
  fare?: {
    currency: string;
    baseFare: number;
    tax: number;
    yqTax?: number;
    additionalTxnFeePub?: number;
    additionalTxnFeeOfrd?: number;
  };
}

export interface TboSearchRequestParams {
  origin: string;
  destination: string;
  departureDate: string; // YYYY-MM-DD
  returnDate?: string | null;
  adultCount: number;
  childCount: number;
  infantCount: number;
  cabinClass?: number; // 1 = All/Economy
  journeyType?: 1 | 2; // 1 = OneWay, 2 = Return
}

export interface TboBookTicketParams {
  traceId: string;
  resultIndex?: string;
  pnr?: string;
  bookingId?: string | number;
  isLcc?: boolean;
  passengers: TboPassengerRequest[];
  agentReferenceNo?: string;
  preferredCurrency?: string;
}

@Injectable()
export class TboClient implements OnModuleInit {
  private readonly logger = new Logger(TboClient.name);
  private readonly config: TboConfig;
  private readonly http: AxiosInstance;
  private cachedTokenId: string | null = null;
  private tokenExpiresAt: number = 0;
  private pendingAuthPromise: Promise<string> | null = null;

  constructor(private readonly tboLogger: TboLoggerService) {
    this.config = getTboConfig();
    this.http = axios.create({
      timeout: 60000,
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
    });
  }

  onModuleInit() {
    const validation = validateTboStartupConfig(this.config);
    for (const warning of validation.warnings) {
      this.logger.warn(`[TBO Startup Config] ${warning}`);
    }
    if (!validation.valid) {
      const msg = `Invalid TBO production/live ticketing configuration: ${validation.errors.join(' ')}`;
      this.logger.error(msg);
      throw new Error(msg);
    }
    this.logger.log(
      `[TBO Startup Config] Environment=${this.config.environment} | LiveTicketing=${this.config.liveTicketingEnabled ? 'ENABLED' : 'STAGING_CERTIFICATION_MODE'}`,
    );
  }

  /**
   * Safe status check to ensure config is loaded without exposing credentials
   */
  getStatus() {
    const liveTicketingEnabled = process.env.TBO_LIVE_TICKETING_ENABLED === 'true';
    const environment: 'STAGING' | 'PRODUCTION' =
      (process.env.TBO_ENVIRONMENT || '').toUpperCase() === 'PRODUCTION' ||
      (liveTicketingEnabled && process.env.NODE_ENV === 'production')
        ? 'PRODUCTION'
        : 'STAGING';

    const statusLabels = getTboStatusLabels({ environment, liveTicketingEnabled });

    return {
      configured: !!(this.config.userName && this.config.authUrl),
      authUrl: this.config.authUrl,
      airUrl: this.config.airUrl,
      clientId: this.config.clientId,
      endUserIp: this.config.endUserIp,
      environment,
      liveTicketingEnabled,
      environmentLabel: statusLabels.environmentLabel,
      ticketingLabel: statusLabels.ticketingLabel,
      modeLabel: statusLabels.modeLabel,
      hasActiveToken: !!this.cachedTokenId && Date.now() < this.tokenExpiresAt,
    };
  }

  /**
   * 1. Authenticate with TBO Staging / Production
   */
  async authenticate(forceRefresh = false): Promise<string> {
    if (!forceRefresh && this.cachedTokenId && Date.now() < this.tokenExpiresAt) {
      return this.cachedTokenId;
    }

    if (!forceRefresh && this.pendingAuthPromise) {
      return this.pendingAuthPromise;
    }

    const authPromise = this.performAuthenticate();
    this.pendingAuthPromise = authPromise;
    try {
      return await authPromise;
    } finally {
      if (this.pendingAuthPromise === authPromise) {
        this.pendingAuthPromise = null;
      }
    }
  }

  private async performAuthenticate(): Promise<string> {

    const requestId = randomUUID();
    const startTime = Date.now();
    const requestPayload = {
      ClientId: this.config.clientId,
      UserName: this.config.userName,
      Password: this.config.password,
      EndUserIp: this.config.endUserIp,
    };

    try {
      const response = await this.http.post(this.config.authUrl, requestPayload, {
        timeout: this.config.authTimeoutMs,
      });
      const durationMs = Date.now() - startTime;
      const data = response.data;

      if (data?.Status === 1 && data?.TokenId) {
        this.cachedTokenId = data.TokenId;
        // Token valid for 24h; refresh after 23h
        this.tokenExpiresAt = Date.now() + 23 * 60 * 60 * 1000;

        this.tboLogger.logTransaction('redacted-logs', {
          environment: this.config.environment,
          agencyCode: this.config.agencyCode,
          apiUsername: this.config.userName,
          method: 'Authenticate',
          timestamp: new Date().toISOString(),
          requestId,
          status: 'SUCCESS',
          httpStatus: response.status,
          durationMs,
          request: requestPayload,
          response: data,
        });

        return data.TokenId;
      } else {
        const errorMsg = data?.Error?.ErrorMessage || 'Unknown authentication error';
        this.tboLogger.logTransaction('errors', {
          environment: this.config.environment,
          agencyCode: this.config.agencyCode,
          apiUsername: this.config.userName,
          method: 'Authenticate',
          timestamp: new Date().toISOString(),
          requestId,
          status: 'FAILED',
          httpStatus: response.status,
          durationMs,
          request: requestPayload,
          response: data,
          error: {
            errorCode: data?.Error?.ErrorCode || 500,
            errorMessage: errorMsg,
          },
        });
        throw new Error(`TBO Authentication failed: [${data?.Error?.ErrorCode}] ${errorMsg}`);
      }
    } catch (error: any) {
      const durationMs = Date.now() - startTime;
      this.tboLogger.logTransaction('errors', {
        environment: this.config.environment,
        agencyCode: this.config.agencyCode,
        apiUsername: this.config.userName,
        method: 'Authenticate',
        timestamp: new Date().toISOString(),
        requestId,
        status: 'FAILED',
        httpStatus: error.response?.status || 500,
        durationMs,
        request: requestPayload,
        response: error.response?.data || { message: error.message },
        error: {
          errorCode: error.code || 500,
          errorMessage: error.message,
        },
      });
      throw error;
    }
  }

  /**
   * 2. Flight Search
   */
  async search(params: TboSearchRequestParams, category: 'sample-verification' | 'redacted-logs' = 'redacted-logs') {
    const tokenId = await this.authenticate();
    const requestId = randomUUID();
    const startTime = Date.now();

    const isReturn = !!params.returnDate || params.journeyType === 2;
    const segments: any[] = [
      {
        Origin: params.origin.toUpperCase(),
        Destination: params.destination.toUpperCase(),
        FlightCabinClass: (params.cabinClass || 1).toString(),
        PreferredDepartureTime: `${params.departureDate}T00:00:00`,
        PreferredArrivalTime: `${params.departureDate}T00:00:00`,
      },
    ];

    if (isReturn && params.returnDate) {
      segments.push({
        Origin: params.destination.toUpperCase(),
        Destination: params.origin.toUpperCase(),
        FlightCabinClass: (params.cabinClass || 1).toString(),
        PreferredDepartureTime: `${params.returnDate}T00:00:00`,
        PreferredArrivalTime: `${params.returnDate}T00:00:00`,
      });
    }

    const requestPayload = {
      EndUserIp: this.config.endUserIp,
      TokenId: tokenId,
      AdultCount: params.adultCount.toString(),
      ChildCount: params.childCount.toString(),
      InfantCount: params.infantCount.toString(),
      DirectFlight: 'false',
      OneStopFlight: 'false',
      JourneyType: isReturn ? '2' : '1',
      PreferredAirlines: null,
      Segments: segments,
      Sources: null,
    };

    const searchUrl = `${this.config.airUrl}Search`;
    this.logger.log(
      `[TBO-Search] [${requestId}] Request start -> ${params.origin} to ${params.destination} on ${params.departureDate} (JourneyType: ${params.journeyType}, Cabin: ${params.cabinClass || 1}, Timeout: ${this.config.searchTimeoutMs}ms)`,
    );

    try {
      const response = await this.http.post(searchUrl, requestPayload, {
        timeout: this.config.searchTimeoutMs,
      });
      const durationMs = Date.now() - startTime;
      const data = response.data;
      const traceId = data?.Response?.TraceId;
      const status = data?.Response?.ResponseStatus === 1 ? 'SUCCESS' : 'FAILED';

      this.logger.log(
        `[TBO-Search] [${requestId}] Response received in ${durationMs}ms -> Status: ${status} | HTTP: ${response.status} | TraceId: ${traceId || 'N/A'}`,
      );

      this.tboLogger.logTransaction(category, {
        environment: this.config.environment,
        agencyCode: this.config.agencyCode,
        apiUsername: this.config.userName,
        method: 'Search',
        timestamp: new Date().toISOString(),
        traceId,
        requestId,
        status,
        httpStatus: response.status,
        durationMs,
        request: requestPayload,
        response: data,
        error: status === 'FAILED' ? data?.Response?.Error : null,
      });

      return data;
    } catch (error: any) {
      const durationMs = Date.now() - startTime;
      this.logger.warn(
        `[TBO-Search] [${requestId}] Request failed in ${durationMs}ms -> Error: [${error.code || 'HTTP_' + (error.response?.status || 500)}] ${error.message}`,
      );

      this.tboLogger.logTransaction('errors', {
        environment: this.config.environment,
        agencyCode: this.config.agencyCode,
        apiUsername: this.config.userName,
        method: 'Search',
        timestamp: new Date().toISOString(),
        requestId,
        status: 'FAILED',
        httpStatus: error.response?.status || 500,
        durationMs,
        request: requestPayload,
        response: error.response?.data || { message: error.message },
        error: { errorCode: error.code || 500, errorMessage: error.message },
      });
      throw error;
    }
  }

  /**
   * 3. FareRule
   */
  async fareRule(traceId: string, resultIndex: string, category: 'sample-verification' | 'redacted-logs' = 'redacted-logs') {
    const tokenId = await this.authenticate();
    const requestId = randomUUID();
    const startTime = Date.now();

    const requestPayload = {
      EndUserIp: this.config.endUserIp,
      TokenId: tokenId,
      TraceId: traceId,
      ResultIndex: resultIndex,
    };

    const url = `${this.config.airUrl}FareRule`;
    try {
      const response = await this.http.post(url, requestPayload, {
        timeout: this.config.fareQuoteTimeoutMs,
      });
      const durationMs = Date.now() - startTime;
      const data = response.data;
      const status = data?.Response?.Error?.ErrorCode === 0 ? 'SUCCESS' : 'FAILED';

      this.tboLogger.logTransaction(category, {
        environment: this.config.environment,
        agencyCode: this.config.agencyCode,
        apiUsername: this.config.userName,
        method: 'FareRule',
        timestamp: new Date().toISOString(),
        traceId,
        requestId,
        status,
        httpStatus: response.status,
        durationMs,
        request: requestPayload,
        response: data,
        error: status === 'FAILED' ? data?.Response?.Error : null,
      });

      return data;
    } catch (error: any) {
      const durationMs = Date.now() - startTime;
      this.tboLogger.logTransaction('errors', {
        environment: this.config.environment,
        agencyCode: this.config.agencyCode,
        apiUsername: this.config.userName,
        method: 'FareRule',
        timestamp: new Date().toISOString(),
        traceId,
        requestId,
        status: 'FAILED',
        httpStatus: error.response?.status || 500,
        durationMs,
        request: requestPayload,
        response: error.response?.data || { message: error.message },
        error: { errorCode: error.code || 500, errorMessage: error.message },
      });
      throw error;
    }
  }

  /**
   * 4. FareQuote
   */
  async fareQuote(traceId: string, resultIndex: string, category: 'sample-verification' | 'redacted-logs' = 'redacted-logs') {
    const tokenId = await this.authenticate();
    const requestId = randomUUID();
    const startTime = Date.now();

    const requestPayload = {
      EndUserIp: this.config.endUserIp,
      TokenId: tokenId,
      TraceId: traceId,
      ResultIndex: resultIndex,
    };

    const url = `${this.config.airUrl}FareQuote`;
    try {
      const response = await this.http.post(url, requestPayload, {
        timeout: this.config.fareQuoteTimeoutMs,
      });
      const durationMs = Date.now() - startTime;
      const data = response.data;
      const status = data?.Response?.ResponseStatus === 1 ? 'SUCCESS' : 'FAILED';

      this.tboLogger.logTransaction(category, {
        environment: this.config.environment,
        agencyCode: this.config.agencyCode,
        apiUsername: this.config.userName,
        method: 'FareQuote',
        timestamp: new Date().toISOString(),
        traceId,
        requestId,
        status,
        httpStatus: response.status,
        durationMs,
        request: requestPayload,
        response: data,
        error: status === 'FAILED' ? data?.Response?.Error : null,
      });

      return data;
    } catch (error: any) {
      const durationMs = Date.now() - startTime;
      this.tboLogger.logTransaction('errors', {
        environment: this.config.environment,
        agencyCode: this.config.agencyCode,
        apiUsername: this.config.userName,
        method: 'FareQuote',
        timestamp: new Date().toISOString(),
        traceId,
        requestId,
        status: 'FAILED',
        httpStatus: error.response?.status || 500,
        durationMs,
        request: requestPayload,
        response: error.response?.data || { message: error.message },
        error: { errorCode: error.code || 500, errorMessage: error.message },
      });
      throw error;
    }
  }

  /**
   * 5. Special Service Request (SSR)
   */
  async ssr(traceId: string, resultIndex: string, category: 'sample-verification' | 'redacted-logs' = 'redacted-logs') {
    const tokenId = await this.authenticate();
    const requestId = randomUUID();
    const startTime = Date.now();

    const requestPayload = {
      EndUserIp: this.config.endUserIp,
      TokenId: tokenId,
      TraceId: traceId,
      ResultIndex: resultIndex,
    };

    const url = `${this.config.airUrl}SSR`;
    try {
      const response = await this.http.post(url, requestPayload);
      const durationMs = Date.now() - startTime;
      const data = response.data;
      const status = data?.Response?.ResponseStatus === 1 ? 'SUCCESS' : 'FAILED';

      this.tboLogger.logTransaction(category, {
        environment: this.config.environment,
        agencyCode: this.config.agencyCode,
        apiUsername: this.config.userName,
        method: 'SSR',
        timestamp: new Date().toISOString(),
        traceId,
        requestId,
        status,
        httpStatus: response.status,
        durationMs,
        request: requestPayload,
        response: data,
        error: status === 'FAILED' ? data?.Response?.Error : null,
      });

      return data;
    } catch (error: any) {
      const durationMs = Date.now() - startTime;
      this.tboLogger.logTransaction('errors', {
        environment: this.config.environment,
        agencyCode: this.config.agencyCode,
        apiUsername: this.config.userName,
        method: 'SSR',
        timestamp: new Date().toISOString(),
        traceId,
        requestId,
        status: 'FAILED',
        httpStatus: error.response?.status || 500,
        durationMs,
        request: requestPayload,
        response: error.response?.data || { message: error.message },
        error: { errorCode: error.code || 500, errorMessage: error.message },
      });
      throw error;
    }
  }

  /**
   * Normalize passenger title and map passenger payload for TBO Book / Ticket APIs.
   */
  private mapPassengersForTbo(passengers: TboPassengerRequest[]) {
    const titleCaseMap: Record<string, string> = {
      MR: 'Mr',
      MS: 'Ms',
      MRS: 'Mrs',
      MSTR: 'Mstr',
      MISS: 'Miss',
    };

    return passengers.map((p, index) => {
      // Rule 4: LeadPax must be true for ONLY ONE passenger
      const isLead = index === 0;

      const rawUpper = (p.title || '').trim().toUpperCase();
      let title = titleCaseMap[rawUpper] || p.title || (p.gender === 1 ? 'Mr' : 'Ms');

      // Rule 7: Male infant title must be 'Mstr', female infant 'Miss'
      if (p.paxType === 3) {
        title = p.gender === 1 ? 'Mstr' : 'Miss';
      } else if (p.paxType === 2) {
        title = p.gender === 1 ? (rawUpper === 'MR' ? 'Mr' : 'Mstr') : 'Miss';
      } else if (p.gender === 1 && title !== 'Mr') {
        title = 'Mr';
      } else if (p.gender === 2 && !['Ms', 'Mrs', 'Miss'].includes(title)) {
        title = 'Ms';
      }

      const paxNode: any = {
        Title: title,
        FirstName: p.firstName,
        LastName: p.lastName,
        PaxType: p.paxType,
        DateOfBirth: p.dateOfBirth || (p.paxType === 3 ? '2025-06-01T00:00:00' : '1990-01-01T00:00:00'),
        Gender: p.gender,
        PassportNo: p.passportNo || '',
        PassportExpiry: p.passportExpiry || '',
        AddressLine1: p.addressLine1 || 'OneWorld Travel Plaza',
        AddressLine2: '',
        City: p.city || 'Delhi',
        CountryCode: p.countryCode || 'IN',
        CountryName: p.countryName || 'India',
        Nationality: p.nationality || 'IN',
        ContactNo: p.contactNo ? p.contactNo.replace(/\D/g, '') : '9999999999',
        Email: p.email || 'traveler@oneworldtours.example',
        IsLeadPax: isLead,
      };

      if (p.fare) {
        paxNode.Fare = {
          Currency: p.fare.currency || 'INR',
          BaseFare: p.fare.baseFare,
          Tax: p.fare.tax,
          YQTax: p.fare.yqTax || 0,
          AdditionalTxnFeePub: p.fare.additionalTxnFeePub || 0,
          AdditionalTxnFeeOfrd: p.fare.additionalTxnFeeOfrd || 0,
        };
      }

      return paxNode;
    });
  }

  /**
   * 6. Book (For GDS Non-LCC reservation hold)
   */
  async book(params: TboBookTicketParams, category: 'sample-verification' | 'redacted-logs' = 'redacted-logs') {
    const tokenId = await this.authenticate();
    const requestId = randomUUID();
    const startTime = Date.now();

    const mappedPassengers = this.mapPassengersForTbo(params.passengers);

    const requestPayload = {
      EndUserIp: this.config.endUserIp,
      TokenId: tokenId,
      TraceId: params.traceId,
      ResultIndex: params.resultIndex,
      Passengers: mappedPassengers,
    };

    const url = `${this.config.airUrl}Book`;
    try {
      const response = await this.http.post(url, requestPayload);
      const durationMs = Date.now() - startTime;
      const data = response.data;
      const status = data?.ResponseStatus === 1 || data?.Response?.ResponseStatus === 1 ? 'SUCCESS' : 'FAILED';

      this.tboLogger.logTransaction(category, {
        environment: this.config.environment,
        agencyCode: this.config.agencyCode,
        apiUsername: this.config.userName,
        method: 'Book',
        timestamp: new Date().toISOString(),
        traceId: params.traceId,
        requestId,
        status,
        httpStatus: response.status,
        durationMs,
        request: requestPayload,
        response: data,
        error: status === 'FAILED' ? data?.Error || data?.Response?.Error : null,
      });

      return data;
    } catch (error: any) {
      const durationMs = Date.now() - startTime;
      this.tboLogger.logTransaction('errors', {
        environment: this.config.environment,
        agencyCode: this.config.agencyCode,
        apiUsername: this.config.userName,
        method: 'Book',
        timestamp: new Date().toISOString(),
        traceId: params.traceId,
        requestId,
        status: 'FAILED',
        httpStatus: error.response?.status || 500,
        durationMs,
        request: requestPayload,
        response: error.response?.data || { message: error.message },
        error: { errorCode: error.code || 500, errorMessage: error.message },
      });
      throw error;
    }
  }

  /**
   * 7. Ticket (For LCC instant ticketing or GDS ticket issuance)
   */
  async ticket(params: TboBookTicketParams, category: 'sample-verification' | 'redacted-logs' = 'redacted-logs') {
    const tokenId = await this.authenticate();
    const requestId = randomUUID();
    const startTime = Date.now();

    const mappedPassengers = this.mapPassengersForTbo(params.passengers);

    const requestPayload: Record<string, unknown> =
      params.isLcc === false && params.pnr && params.bookingId
        ? {
            EndUserIp: this.config.endUserIp,
            TokenId: tokenId,
            TraceId: params.traceId,
            PNR: params.pnr,
            BookingId: Number(params.bookingId) || params.bookingId,
            PreferredCurrency: params.preferredCurrency || null,
            AgentReferenceNo: params.agentReferenceNo || `REF-${Date.now()}`,
          }
        : {
            EndUserIp: this.config.endUserIp,
            TokenId: tokenId,
            TraceId: params.traceId,
            ResultIndex: params.resultIndex,
            PreferredCurrency: params.preferredCurrency || null,
            AgentReferenceNo: params.agentReferenceNo || `REF-${Date.now()}`,
            Passengers: mappedPassengers,
          };

    const url = `${this.config.airUrl}Ticket`;
    try {
      const response = await this.http.post(url, requestPayload);
      const durationMs = Date.now() - startTime;
      const data = response.data;
      const status = data?.Response?.ResponseStatus === 1 || data?.ResponseStatus === 1 ? 'SUCCESS' : 'FAILED';

      this.tboLogger.logTransaction(category, {
        environment: this.config.environment,
        agencyCode: this.config.agencyCode,
        apiUsername: this.config.userName,
        method: 'Ticket',
        timestamp: new Date().toISOString(),
        traceId: params.traceId,
        requestId,
        status,
        httpStatus: response.status,
        durationMs,
        request: requestPayload,
        response: data,
        error: status === 'FAILED' ? data?.Response?.Error || data?.Error : null,
      });

      return data;
    } catch (error: any) {
      const durationMs = Date.now() - startTime;
      this.tboLogger.logTransaction('errors', {
        environment: this.config.environment,
        agencyCode: this.config.agencyCode,
        apiUsername: this.config.userName,
        method: 'Ticket',
        timestamp: new Date().toISOString(),
        traceId: params.traceId,
        requestId,
        status: 'FAILED',
        httpStatus: error.response?.status || 500,
        durationMs,
        request: requestPayload,
        response: error.response?.data || { message: error.message },
        error: { errorCode: error.code || 500, errorMessage: error.message },
      });
      throw error;
    }
  }

  /**
   * 8. GetBookingDetails
   */
  async getBookingDetails(
    lookup: { bookingId?: string | number; pnr?: string; traceId?: string },
    category: 'sample-verification' | 'redacted-logs' = 'redacted-logs',
  ) {
    const tokenId = await this.authenticate();
    const requestId = randomUUID();
    const startTime = Date.now();

    const requestPayload: any = {
      EndUserIp: this.config.endUserIp,
      TokenId: tokenId,
    };

    if (lookup.bookingId) requestPayload.BookingId = lookup.bookingId.toString();
    if (lookup.pnr) requestPayload.PNR = lookup.pnr;
    if (lookup.traceId) requestPayload.TraceId = lookup.traceId;

    const url = `${this.config.airUrl}GetBookingDetails`;
    try {
      const response = await this.http.post(url, requestPayload);
      const durationMs = Date.now() - startTime;
      const data = response.data;
      const status = data?.Response?.Error?.ErrorCode === 0 || data?.Response?.ResponseStatus === 1 ? 'SUCCESS' : 'FAILED';

      this.tboLogger.logTransaction(category, {
        environment: this.config.environment,
        agencyCode: this.config.agencyCode,
        apiUsername: this.config.userName,
        method: 'GetBookingDetails',
        timestamp: new Date().toISOString(),
        traceId: lookup.traceId || null,
        requestId,
        status,
        httpStatus: response.status,
        durationMs,
        request: requestPayload,
        response: data,
        error: status === 'FAILED' ? data?.Response?.Error : null,
      });

      return data;
    } catch (error: any) {
      const durationMs = Date.now() - startTime;
      this.tboLogger.logTransaction('errors', {
        environment: this.config.environment,
        agencyCode: this.config.agencyCode,
        apiUsername: this.config.userName,
        method: 'GetBookingDetails',
        timestamp: new Date().toISOString(),
        traceId: lookup.traceId || null,
        requestId,
        status: 'FAILED',
        httpStatus: error.response?.status || 500,
        durationMs,
        request: requestPayload,
        response: error.response?.data || { message: error.message },
        error: { errorCode: error.code || 500, errorMessage: error.message },
      });
      throw error;
    }
  }

  /**
   * 9. GetCancellationCharges — retrieve prospective airline/provider cancellation charges
   * Official TBO Air REST endpoint: ${airUrl}GetCancellationCharges
   */
  async getCancellationCharges(
    params: { bookingId: string | number; requestType?: 1 | 2; bookingMode?: number },
    category: 'sample-verification' | 'redacted-logs' = 'redacted-logs',
  ) {
    const tokenId = await this.authenticate();
    const requestId = randomUUID();
    const startTime = Date.now();

    const requestPayload = {
      EndUserIp: this.config.endUserIp,
      TokenId: tokenId,
      BookingId: Number(params.bookingId) || params.bookingId,
      RequestType: params.requestType || 1,
      BookingMode: params.bookingMode || 5,
    };

    const url = `${this.config.airUrl}GetCancellationCharges`;
    try {
      const response = await this.http.post(url, requestPayload, {
        timeout: this.config.fareQuoteTimeoutMs,
      });
      const durationMs = Date.now() - startTime;
      const data = response.data;
      const status =
        data?.Response?.ResponseStatus === 1 || data?.ResponseStatus === 1
          ? 'SUCCESS'
          : 'FAILED';

      this.tboLogger.logTransaction(category, {
        environment: this.config.environment,
        agencyCode: this.config.agencyCode,
        apiUsername: this.config.userName,
        method: 'GetCancellationCharges',
        timestamp: new Date().toISOString(),
        traceId: data?.Response?.TraceId || data?.TraceId || null,
        requestId,
        status,
        httpStatus: response.status,
        durationMs,
        request: requestPayload,
        response: data,
        error: status === 'FAILED' ? data?.Response?.Error || data?.Error : null,
      });

      return data;
    } catch (error: any) {
      const durationMs = Date.now() - startTime;
      this.tboLogger.logTransaction('errors', {
        environment: this.config.environment,
        agencyCode: this.config.agencyCode,
        apiUsername: this.config.userName,
        method: 'GetCancellationCharges',
        timestamp: new Date().toISOString(),
        requestId,
        status: 'FAILED',
        httpStatus: error.response?.status || 500,
        durationMs,
        request: requestPayload,
        response: error.response?.data || { message: error.message },
        error: { errorCode: error.code || 500, errorMessage: error.message },
      });
      throw error;
    }
  }

  /**
   * 10. SendChangeRequest — submit Full Cancellation (1), Partial Cancellation (2), or Reissuance (3)
   * Official TBO Air REST endpoint: ${airUrl}SendChangeRequest
   */
  async sendChangeRequest(
    params: {
      bookingId: string | number;
      requestType: 1 | 2 | 3;
      cancellationType: 0 | 1 | 2 | 3;
      remarks: string;
      ticketIds?: number[];
      sectors?: Array<{ Origin: string; Destination: string }>;
    },
    category: 'sample-verification' | 'redacted-logs' = 'redacted-logs',
  ) {
    const tokenId = await this.authenticate();
    const requestId = randomUUID();
    const startTime = Date.now();

    const requestPayload: Record<string, unknown> = {
      EndUserIp: this.config.endUserIp,
      TokenId: tokenId,
      BookingId: Number(params.bookingId) || params.bookingId,
      RequestType: params.requestType,
      CancellationType: params.cancellationType,
      Remarks: params.remarks || 'Post-booking request',
    };

    if (params.ticketIds && params.ticketIds.length > 0) {
      requestPayload.TicketId = params.ticketIds;
    }
    if (params.sectors && params.sectors.length > 0) {
      requestPayload.Sectors = params.sectors;
    }

    const url = `${this.config.airUrl}SendChangeRequest`;
    try {
      const response = await this.http.post(url, requestPayload, {
        timeout: 45000,
      });
      const durationMs = Date.now() - startTime;
      const data = response.data;
      const status =
        data?.Response?.ResponseStatus === 1 || data?.ResponseStatus === 1
          ? 'SUCCESS'
          : 'FAILED';

      this.tboLogger.logTransaction(category, {
        environment: this.config.environment,
        agencyCode: this.config.agencyCode,
        apiUsername: this.config.userName,
        method: 'SendChangeRequest',
        timestamp: new Date().toISOString(),
        traceId: data?.Response?.TraceId || data?.TraceId || null,
        requestId,
        status,
        httpStatus: response.status,
        durationMs,
        request: requestPayload,
        response: data,
        error: status === 'FAILED' ? data?.Response?.Error || data?.Error : null,
      });

      return data;
    } catch (error: any) {
      const durationMs = Date.now() - startTime;
      this.tboLogger.logTransaction('errors', {
        environment: this.config.environment,
        agencyCode: this.config.agencyCode,
        apiUsername: this.config.userName,
        method: 'SendChangeRequest',
        timestamp: new Date().toISOString(),
        requestId,
        status: 'FAILED',
        httpStatus: error.response?.status || 500,
        durationMs,
        request: requestPayload,
        response: error.response?.data || { message: error.message },
        error: { errorCode: error.code || 500, errorMessage: error.message },
      });
      throw error;
    }
  }

  /**
   * 11. GetChangeRequestStatus — poll processing outcome, CancellationCharge & RefundedAmount
   * Official TBO Air REST endpoint: ${airUrl}GetChangeRequestStatus
   */
  async getChangeRequestStatus(
    changeRequestId: string | number,
    category: 'sample-verification' | 'redacted-logs' = 'redacted-logs',
  ) {
    const tokenId = await this.authenticate();
    const requestId = randomUUID();
    const startTime = Date.now();

    const requestPayload = {
      EndUserIp: this.config.endUserIp,
      TokenId: tokenId,
      ChangeRequestId: Number(changeRequestId) || changeRequestId,
    };

    const url = `${this.config.airUrl}GetChangeRequestStatus`;
    try {
      const response = await this.http.post(url, requestPayload, {
        timeout: this.config.fareQuoteTimeoutMs,
      });
      const durationMs = Date.now() - startTime;
      const data = response.data;
      const status =
        data?.Response?.ResponseStatus === 1 || data?.ResponseStatus === 1
          ? 'SUCCESS'
          : 'FAILED';

      this.tboLogger.logTransaction(category, {
        environment: this.config.environment,
        agencyCode: this.config.agencyCode,
        apiUsername: this.config.userName,
        method: 'GetChangeRequestStatus',
        timestamp: new Date().toISOString(),
        traceId: data?.Response?.TraceId || data?.TraceId || null,
        requestId,
        status,
        httpStatus: response.status,
        durationMs,
        request: requestPayload,
        response: data,
        error: status === 'FAILED' ? data?.Response?.Error || data?.Error : null,
      });

      return data;
    } catch (error: any) {
      const durationMs = Date.now() - startTime;
      this.tboLogger.logTransaction('errors', {
        environment: this.config.environment,
        agencyCode: this.config.agencyCode,
        apiUsername: this.config.userName,
        method: 'GetChangeRequestStatus',
        timestamp: new Date().toISOString(),
        requestId,
        status: 'FAILED',
        httpStatus: error.response?.status || 500,
        durationMs,
        request: requestPayload,
        response: error.response?.data || { message: error.message },
        error: { errorCode: error.code || 500, errorMessage: error.message },
      });
      throw error;
    }
  }

  /**
   * 12. ReleasePNRRequest — release un-ticketed GDS hold PNR
   * Official TBO Air REST endpoint: ${airUrl}ReleasePNRRequest
   */
  async releasePnrRequest(
    params: { bookingId: string | number; source?: string | number },
    category: 'sample-verification' | 'redacted-logs' = 'redacted-logs',
  ) {
    const tokenId = await this.authenticate();
    const requestId = randomUUID();
    const startTime = Date.now();

    const requestPayload = {
      EndUserIp: this.config.endUserIp,
      TokenId: tokenId,
      BookingId: Number(params.bookingId) || params.bookingId,
      Source: String(params.source ?? '4'),
    };

    const url = `${this.config.airUrl}ReleasePNRRequest`;
    try {
      const response = await this.http.post(url, requestPayload, {
        timeout: this.config.fareQuoteTimeoutMs,
      });
      const durationMs = Date.now() - startTime;
      const data = response.data;
      const status =
        data?.Response?.ResponseStatus === 1 || data?.ResponseStatus === 1
          ? 'SUCCESS'
          : 'FAILED';

      this.tboLogger.logTransaction(category, {
        environment: this.config.environment,
        agencyCode: this.config.agencyCode,
        apiUsername: this.config.userName,
        method: 'ReleasePNRRequest',
        timestamp: new Date().toISOString(),
        traceId: data?.Response?.TraceId || data?.TraceId || null,
        requestId,
        status,
        httpStatus: response.status,
        durationMs,
        request: requestPayload,
        response: data,
        error: status === 'FAILED' ? data?.Response?.Error || data?.Error : null,
      });

      return data;
    } catch (error: any) {
      const durationMs = Date.now() - startTime;
      this.tboLogger.logTransaction('errors', {
        environment: this.config.environment,
        agencyCode: this.config.agencyCode,
        apiUsername: this.config.userName,
        method: 'ReleasePNRRequest',
        timestamp: new Date().toISOString(),
        requestId,
        status: 'FAILED',
        httpStatus: error.response?.status || 500,
        durationMs,
        request: requestPayload,
        response: error.response?.data || { message: error.message },
        error: { errorCode: error.code || 500, errorMessage: error.message },
      });
      throw error;
    }
  }
}
