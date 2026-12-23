import * as dotenv from 'dotenv';
import * as path from 'path';

// Load environment from apps/api/.env
dotenv.config({ path: path.resolve(__dirname, '../.env') });

import { TboClient } from '../src/integrations/tbo/tbo.client';
import { TboLoggerService } from '../src/integrations/tbo/tbo-logger.service';

async function runOfficialSampleVerification() {
  console.log('================================================================');
  console.log('ONE WORLD TOURS AND TRAVEL — OFFICIAL TBO SAMPLE VERIFICATION');
  console.log('Scenario: DEL -> BOM Return (2 Adults + 1 Child + 1 Infant)');
  console.log('Environment: STAGING / TEST');
  console.log('================================================================\n');

  const logger = new TboLoggerService();
  const client = new TboClient(logger);

  try {
    // 1. Authenticate
    console.log('[1/8] Executing Authenticate...');
    const tokenId = await client.authenticate(true);
    console.log(`[1/8] Authenticate SUCCESS! TokenId obtained: ${tokenId.slice(0, 8)}...[REDACTED]\n`);

    // Calculate valid departure (+3 days) and return (+6 days)
    const now = new Date();
    const depDate = new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
    const retDate = new Date(now.getTime() + 6 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];

    // 2. Search (Mandatory Sample: DEL-BOM Return, 2 Adults, 1 Child, 1 Infant)
    console.log(`[2/8] Executing Search (DEL -> BOM Return: ${depDate} to ${retDate})...`);
    console.log('Passengers: 2 Adults + 1 Child + 1 Infant (Total 4)');
    const searchRes = await client.search(
      {
        origin: 'DEL',
        destination: 'BOM',
        departureDate: depDate,
        returnDate: retDate,
        adultCount: 2,
        childCount: 1,
        infantCount: 1,
        journeyType: 2,
      },
      'sample-verification',
    );

    const traceId = searchRes?.Response?.TraceId;
    const responseStatus = searchRes?.Response?.ResponseStatus;
    const results = searchRes?.Response?.Results || [];

    console.log(`[2/8] Search ResponseStatus: ${responseStatus}, TraceId: ${traceId}`);
    console.log(`[2/8] Outbound Flights: ${results[0]?.length || 0}, Inbound Flights: ${results[1]?.length || 0}\n`);

    if (!results[0] || results[0].length === 0) {
      console.error('[!] No outbound flights available in staging inventory for selected dates.');
      return;
    }

    // Select the first valid flight offer
    const selectedFlight = results[0][0];
    const resultIndex = selectedFlight.ResultIndex;
    const isLcc = selectedFlight.IsLCC;
    const airline = selectedFlight.AirlineCode || selectedFlight.Segments?.[0]?.[0]?.Airline?.AirlineCode || '6E';
    const totalFare = selectedFlight.Fare?.PublishedFare || selectedFlight.Fare?.TotalB2BPrice || 10000;

    console.log(`Selected Outbound Flight: Airline ${airline}, IsLCC: ${isLcc}, ResultIndex: ${resultIndex.slice(0, 15)}...`);
    console.log(`Published Total Fare: INR ${totalFare}\n`);

    // 3. FareRule
    console.log('[3/8] Executing FareRule...');
    try {
      const fareRuleRes = await client.fareRule(traceId, resultIndex, 'sample-verification');
      const rulesCount = fareRuleRes?.Response?.FareRules?.length || 0;
      console.log(`[3/8] FareRule SUCCESS! Found ${rulesCount} rule entries.\n`);
    } catch (e: any) {
      console.warn(`[3/8] FareRule Warning: ${e.message}\n`);
    }

    // 4. FareQuote
    console.log('[4/8] Executing FareQuote...');
    const fareQuoteRes = await client.fareQuote(traceId, resultIndex, 'sample-verification');
    const fqStatus = fareQuoteRes?.Response?.ResponseStatus;
    const isPriceChanged = fareQuoteRes?.Response?.IsPriceChanged;
    const confirmedFare = fareQuoteRes?.Response?.Results?.Fare;
    console.log(`[4/8] FareQuote ResponseStatus: ${fqStatus}, PriceChanged: ${isPriceChanged}`);
    console.log(`[4/8] BaseFare: INR ${confirmedFare?.BaseFare}, Tax: INR ${confirmedFare?.Tax}\n`);

    // 5. SSR (Optional)
    console.log('[5/8] Executing SSR (Special Service Requests)...');
    try {
      const ssrRes = await client.ssr(traceId, resultIndex, 'sample-verification');
      console.log(`[5/8] SSR ResponseStatus: ${ssrRes?.Response?.ResponseStatus}\n`);
    } catch (e: any) {
      console.warn(`[5/8] SSR Warning: ${e.message}\n`);
    }

    // Prepare 4 Passengers strictly conforming to TBO Sample Verification rules
    // Rule 10: Divide BaseFare and Tax by total passenger count (4)
    const basePerPax = Math.round((confirmedFare?.BaseFare || 10000) / 4);
    const taxPerPax = Math.round((confirmedFare?.Tax || 2000) / 4);

    const samplePassengers = [
      {
        title: 'Mr',
        firstName: 'Amit',
        lastName: 'Sharma',
        paxType: 1 as const, // Adult 1
        gender: 1 as const, // Male
        dateOfBirth: '1988-06-15T00:00:00',
        addressLine1: 'Connaught Place 12',
        city: 'Delhi',
        countryCode: 'IN',
        countryName: 'India',
        nationality: 'IN',
        contactNo: '9999999999',
        email: 'operations@oneworldtours.example',
        fare: { currency: 'INR', baseFare: basePerPax, tax: taxPerPax },
      },
      {
        title: 'Mrs',
        firstName: 'Sunita',
        lastName: 'Sharma',
        paxType: 1 as const, // Adult 2
        gender: 2 as const, // Female
        dateOfBirth: '1992-09-20T00:00:00',
        addressLine1: 'Connaught Place 12',
        city: 'Delhi',
        countryCode: 'IN',
        countryName: 'India',
        nationality: 'IN',
        fare: { currency: 'INR', baseFare: basePerPax, tax: taxPerPax },
      },
      {
        title: 'Master',
        firstName: 'Rohan',
        lastName: 'Sharma',
        paxType: 2 as const, // Child
        gender: 1 as const, // Male
        dateOfBirth: '2018-03-10T00:00:00',
        addressLine1: 'Connaught Place 12',
        city: 'Delhi',
        countryCode: 'IN',
        countryName: 'India',
        nationality: 'IN',
        fare: { currency: 'INR', baseFare: basePerPax, tax: taxPerPax },
      },
      {
        title: 'Mstr', // Mandatory Rule 7 for male infant
        firstName: 'Kabir',
        lastName: 'Sharma',
        paxType: 3 as const, // Infant
        gender: 1 as const, // Male
        dateOfBirth: '2025-05-01T00:00:00',
        addressLine1: 'Connaught Place 12',
        city: 'Delhi',
        countryCode: 'IN',
        countryName: 'India',
        nationality: 'IN',
        fare: { currency: 'INR', baseFare: basePerPax, tax: taxPerPax },
      },
    ];

    let bookingId: number | string | undefined;
    let pnr: string | undefined;

    if (isLcc) {
      // 6/7. LCC Single-Step Ticketing Flow
      console.log('[6/8] Executing LCC Ticket request (Direct Issuance Flow)...');
      try {
        const ticketRes = await client.ticket(
          {
            traceId,
            resultIndex,
            passengers: samplePassengers,
            agentReferenceNo: `OW-SMPL-${Date.now()}`,
          },
          'sample-verification',
        );

        console.log(`[6/8] Ticket Response:`, JSON.stringify(ticketRes, null, 2));
        bookingId = ticketRes?.Response?.Response?.BookingId || ticketRes?.Response?.BookingId;
        pnr = ticketRes?.Response?.Response?.PNR || ticketRes?.Response?.PNR;
      } catch (ticketErr: any) {
        console.warn(`[6/8] Staging Ticketing Notice: ${ticketErr.message}`);
      }
    } else {
      // 6/7. Non-LCC Two-Step Flow (Book -> Ticket)
      console.log('[6/8] Executing Non-LCC Book request (GDS Reservation Hold Flow)...');
      try {
        const bookRes = await client.book(
          {
            traceId,
            resultIndex,
            passengers: samplePassengers,
          },
          'sample-verification',
        );

        console.log(`[6/8] Book Response:`, JSON.stringify(bookRes, null, 2));
        bookingId = bookRes?.Response?.BookingId || bookRes?.BookingId;
        pnr = bookRes?.Response?.PNR || bookRes?.PNR;

        if (bookingId && pnr) {
          console.log('[7/8] Executing Non-LCC Ticket request against held PNR...');
          const ticketRes = await client.ticket(
            {
              traceId,
              resultIndex,
              passengers: samplePassengers,
            },
            'sample-verification',
          );
          console.log(`[7/8] Ticket Response:`, JSON.stringify(ticketRes, null, 2));
        }
      } catch (bookErr: any) {
        console.warn(`[6/8] Staging Booking Notice: ${bookErr.message}`);
      }
    }

    // 8. GetBookingDetails
    console.log('[8/8] Executing GetBookingDetails...');
    try {
      const detailsRes = await client.getBookingDetails(
        {
          bookingId,
          pnr,
          traceId,
        },
        'sample-verification',
      );
      console.log(`[8/8] GetBookingDetails Response:`, JSON.stringify(detailsRes, null, 2));
    } catch (detailsErr: any) {
      console.warn(`[8/8] GetBookingDetails Notice: ${detailsErr.message}`);
    }

    console.log('\n================================================================');
    console.log('OFFICIAL SAMPLE VERIFICATION WORKFLOW EXECUTION COMPLETE');
    console.log('Evidence captured in artifacts/tbo/sample-verification/');
    console.log('================================================================\n');
  } catch (error: any) {
    console.error('Sample Verification Execution Error:', error.message);
  }
}

runOfficialSampleVerification();
