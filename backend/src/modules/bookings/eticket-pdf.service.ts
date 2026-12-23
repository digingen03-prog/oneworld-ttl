import {
  Injectable,
  BadRequestException,
  ForbiddenException,
  NotFoundException,
  Logger,
} from '@nestjs/common';
import * as fs from 'fs/promises';
import * as fsSync from 'fs';
import * as path from 'path';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const pdfkitModule = require('pdfkit');
const PDFDocument: any = pdfkitModule?.default || pdfkitModule;
// eslint-disable-next-line @typescript-eslint/no-require-imports
const sharpModule = require('sharp');
const sharp: any = sharpModule?.default || sharpModule;
import { BookingStatus } from '../../common/types';
import { PrismaService } from '../../database/prisma.service';
import { StorageService } from '../profile/storage.service';

export interface BrandingSnapshot {
  accountType: 'INDIVIDUAL' | 'TRAVEL_AGENCY' | 'CORPORATE';
  headerRoleLabel: string;
  brandName: string;
  legalName: string | null;
  logoFileId: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  website: string | null;
  registeredAddress: string | null;
  officeAddress: string | null;
  country: string | null;
  state: string | null;
  city: string | null;
  postalCode: string | null;
  registrationNumber: string | null;
  gstNumber: string | null;
  taxId: string | null;
  contactPerson: string | null;
}

@Injectable()
export class EticketPdfService {
  private readonly logger = new Logger(EticketPdfService.name);
  private readonly airlineLogoDir: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly storageService: StorageService,
  ) {
    const candidates = [
      path.resolve(process.cwd(), 'assets/airline-logos'),
      path.resolve(__dirname, '../../../assets/airline-logos'),
      path.resolve(__dirname, '../../../../assets/airline-logos'),
      path.resolve(process.cwd(), '../frontend/public/Arikine logo'),
    ];
    this.airlineLogoDir =
      candidates.find((dir) => fsSync.existsSync(dir)) || candidates[0];
  }

  /**
   * Enforce strict booking access isolation across Individual, Travel Agency, Corporate, and Super Admin.
   */
  assertBookingAccess(
    booking: { businessAccountId: string | null; customerId: string },
    user: { role?: string; businessAccountId?: string | null; customerId?: string | null },
  ) {
    if (!user) {
      throw new ForbiddenException('Authentication is required to access this booking.');
    }

    if (user.role === 'SUPER_ADMIN') {
      return;
    }

    if (user.businessAccountId) {
      if (booking.businessAccountId !== user.businessAccountId) {
        throw new ForbiddenException('You do not have permission to access this company booking.');
      }
      return;
    }

    if (booking.businessAccountId || !user.customerId || booking.customerId !== user.customerId) {
      throw new ForbiddenException('You do not have permission to access this booking.');
    }
  }

  /**
   * Build an immutable branding snapshot from current booking + business account state.
   */
  buildBrandingSnapshot(booking: any): BrandingSnapshot {
    const ba = booking.businessAccount;

    if (ba && (ba.type === 'TRAVEL_AGENCY' || ba.type === 'CORPORATE')) {
      const accountType = ba.type as 'TRAVEL_AGENCY' | 'CORPORATE';
      return {
        accountType,
        headerRoleLabel:
          accountType === 'TRAVEL_AGENCY'
            ? 'ISSUING TRAVEL AGENCY'
            : 'CORPORATE TRAVEL PROGRAM',
        brandName: ba.name,
        legalName: ba.legalName || null,
        logoFileId: ba.logoFileId || null,
        contactEmail: ba.contactEmail || null,
        contactPhone: ba.contactPhone || null,
        website: ba.website || null,
        registeredAddress: ba.registeredAddress || ba.address || null,
        officeAddress: ba.officeAddress || null,
        country: ba.country || null,
        state: ba.state || null,
        city: ba.city || null,
        postalCode: ba.postalCode || null,
        registrationNumber: ba.registrationNumber || null,
        gstNumber: ba.gstNumber || null,
        taxId: ba.taxId || null,
        contactPerson: ba.contactPerson || null,
      };
    }

    return {
      accountType: 'INDIVIDUAL',
      headerRoleLabel: 'OFFICIAL FLIGHT E-TICKET',
      brandName: 'ONE WORLD TOURS AND TRAVEL',
      legalName: 'ONE WORLD TOURS AND TRAVEL',
      logoFileId: null,
      contactEmail: 'support@oneworldtours.example',
      contactPhone: '+91 1800-102-0900',
      website: 'https://oneworldtours.example',
      registeredAddress: 'One World Aviation Plaza, Connaught Place',
      officeAddress: null,
      country: 'India',
      state: 'Delhi',
      city: 'New Delhi',
      postalCode: '110001',
      registrationNumber: null,
      gstNumber: null,
      taxId: null,
      contactPerson: null,
    };
  }

  /**
   * Load and convert a stored company logo into a PDFKit-compatible PNG buffer.
   */
  private async loadCompanyLogoPng(logoFileId: string | null): Promise<Buffer | null> {
    if (!logoFileId) return null;
    try {
      const raw = await this.storageService.readFileBufferByIdInternal(logoFileId);
      return await sharp(raw).png().toBuffer();
    } catch (err: any) {
      this.logger.warn(`Unable to embed company logo fileId=${logoFileId}: ${err?.message}`);
      return null;
    }
  }

  /**
   * Safely resolve and convert local IATA airline asset (.gif/.png/.jpg) into PNG for PDFKit embedding.
   */
  private async loadAirlineLogoPng(airlineCode: string): Promise<Buffer | null> {
    const cleanCode = (airlineCode || '').trim().toUpperCase();
    if (!/^[A-Z0-9]{2,3}$/.test(cleanCode)) {
      return null;
    }

    const candidateFiles = [
      `${cleanCode}.png`,
      `${cleanCode}.jpg`,
      `${cleanCode}.jpeg`,
      `${cleanCode}.gif`,
      `${cleanCode}.webp`,
    ];

    for (const file of candidateFiles) {
      const resolved = path.resolve(this.airlineLogoDir, file);
      if (!resolved.startsWith(this.airlineLogoDir + path.sep)) {
        continue;
      }
      try {
        await fs.access(resolved);
        const buf = await fs.readFile(resolved);
        return await sharp(buf).png().toBuffer();
      } catch {
        // try next candidate extension
      }
    }

    return null;
  }

  /**
   * Format currency safely for PDF standard WinAnsi fonts (uses clean ISO currency codes e.g. INR 5,747.50).
   */
  private formatMoney(amount: number, currency = 'INR'): string {
    const cur = (currency || 'INR').toUpperCase();
    const safeAmount = Number.isFinite(amount) ? amount : 0;
    const formatted = safeAmount.toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    return `${cur} ${formatted}`;
  }

  private formatDateTime(value: Date | string | null | undefined): { date: string; time: string } {
    if (!value) return { date: '-', time: '--:--' };
    const dt = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(dt.getTime())) return { date: '-', time: '--:--' };

    const date = dt.toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    });
    const time = dt.toLocaleTimeString('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: 'UTC',
    });
    return { date, time };
  }

  private formatDuration(minutes?: number | null): string {
    if (!minutes || minutes <= 0) return '-';
    const hrs = Math.floor(minutes / 60);
    const mins = minutes % 60;
    return hrs > 0 ? `${hrs}h ${mins}m` : `${mins}m`;
  }

  private sanitizeFilenamePart(value: string, fallback: string): string {
    const cleaned = (value || '')
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 32);
    return cleaned || fallback;
  }

  /**
   * Draw clean vector brand emblem for ONE WORLD TOURS AND TRAVEL (used for Individual retail PDFs).
   */
  private drawOneWorldVectorEmblem(doc: any, x: number, y: number, size = 44) {
    doc.save();
    doc.roundedRect(x, y, size, size, 8).fill('#0f172a');
    const cx = x + size / 2;
    const cy = y + size / 2;
    const r = size * 0.31;
    doc.circle(cx, cy, r).lineWidth(1.5).stroke('#38bdf8');
    doc.ellipse(cx, cy, r * 0.48, r).lineWidth(1.1).stroke('#7dd3fc');
    doc
      .moveTo(cx - r, cy)
      .lineTo(cx + r, cy)
      .lineWidth(1.1)
      .stroke('#7dd3fc');
    doc
      .moveTo(cx - r * 0.65, cy - r * 0.45)
      .lineTo(cx + r * 0.72, cy - r * 0.15)
      .lineTo(cx - r * 0.2, cy + r * 0.45)
      .closePath()
      .fill('#f8fafc');
    doc.restore();
  }

  /**
   * Generate a verified A4 flight E-Ticket PDF buffer strictly for TICKETED bookings.
   */
  async generatePdfForBooking(
    reference: string,
    requestingUser: any,
  ): Promise<{ buffer: Buffer; filename: string; contentType: string }> {
    const booking = await this.prisma.booking.findUnique({
      where: { bookingReference: reference },
      include: {
        passengers: { orderBy: { id: 'asc' } },
        segments: { orderBy: { departureTime: 'asc' } },
        priceBreakdown: true,
        customer: true,
        payments: { orderBy: { createdAt: 'desc' } },
        tickets: { orderBy: { issueDate: 'asc' } },
        businessAccount: true,
      },
    });

    if (!booking) {
      throw new NotFoundException(`Booking with reference ${reference} not found.`);
    }

    this.assertBookingAccess(booking, requestingUser);

    const hasIssuedTicket =
      Array.isArray(booking.tickets) &&
      booking.tickets.some((t) => t.status === 'ISSUED' && Boolean(t.ticketNumber));

    if (
      booking.status !== BookingStatus.TICKETED ||
      !booking.tboPnr ||
      !hasIssuedTicket
    ) {
      throw new BadRequestException(
        `E-Ticket PDF is only available after final ticket issuance (current status: ${booking.status}).`,
      );
    }

    // Use persisted immutable branding snapshot if available; otherwise freeze once for legacy ticketed rows
    let snapshot: BrandingSnapshot;
    if (booking.brandingSnapshot && typeof booking.brandingSnapshot === 'object') {
      snapshot = booking.brandingSnapshot as unknown as BrandingSnapshot;
    } else {
      snapshot = this.buildBrandingSnapshot(booking);
      await this.prisma.booking.update({
        where: { id: booking.id },
        data: {
          brandingSnapshot: snapshot as any,
          ticketIssuedAt: booking.ticketIssuedAt || booking.tickets[0]?.issueDate || new Date(),
        },
      });
    }

    const companyLogoPng =
      snapshot.accountType === 'INDIVIDUAL'
        ? null
        : await this.loadCompanyLogoPng(snapshot.logoFileId);

    const airlineLogos = new Map<string, Buffer | null>();
    for (const seg of booking.segments) {
      const code = (seg.airlineCode || '').toUpperCase();
      if (code && !airlineLogos.has(code)) {
        airlineLogos.set(code, await this.loadAirlineLogoPng(code));
      }
    }

    const buffer = await this.renderPdfDocument({
      booking,
      snapshot,
      companyLogoPng,
      airlineLogos,
    });

    const brandPart =
      snapshot.accountType === 'INDIVIDUAL'
        ? 'ONEWORLD'
        : this.sanitizeFilenamePart(snapshot.brandName, 'B2B');
    const refPart = this.sanitizeFilenamePart(
      booking.tboPnr || booking.bookingReference,
      booking.bookingReference,
    );

    return {
      buffer,
      filename: `${brandPart}-ETICKET-${refPart}.pdf`,
      contentType: 'application/pdf',
    };
  }

  private async renderPdfDocument(params: {
    booking: any;
    snapshot: BrandingSnapshot;
    companyLogoPng: Buffer | null;
    airlineLogos: Map<string, Buffer | null>;
  }): Promise<Buffer> {
    const { booking, snapshot, companyLogoPng, airlineLogos } = params;

    return new Promise<Buffer>((resolve, reject) => {
      const doc = new PDFDocument({
        size: 'A4',
        margin: 36,
        bufferPages: true,
        info: {
          Title: `Flight E-Ticket - ${booking.tboPnr || booking.bookingReference}`,
          Author: snapshot.brandName,
          Subject: `Flight Itinerary & E-Ticket Receipt (${booking.origin} - ${booking.destination})`,
          Creator: 'ONE WORLD TOURS AND TRAVEL Ticketing Engine',
        },
      });

      const chunks: Buffer[] = [];
      doc.on('data', (chunk: Buffer) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      const pageWidth = doc.page.width; // ~595.28
      const margin = 36;
      const contentWidth = pageWidth - margin * 2; // ~523.28

      const ensureSpace = (neededHeight: number) => {
        if (doc.y + neededHeight > doc.page.height - 64) {
          doc.addPage();
          doc.y = margin;
        }
      };

      // -----------------------------------------------------------------------
      // 1. HEADER BAR & BRANDING BLOCK
      // -----------------------------------------------------------------------
      const headerTop = margin;
      const isB2B = snapshot.accountType !== 'INDIVIDUAL';

      // Top accent line
      const accentColor =
        snapshot.accountType === 'CORPORATE'
          ? '#4338ca'
          : snapshot.accountType === 'TRAVEL_AGENCY'
            ? '#0369a1'
            : '#0f172a';

      doc.rect(margin, headerTop, contentWidth, 4).fill(accentColor);

      const brandStartY = headerTop + 14;
      let textLeftX = margin;

      if (snapshot.accountType === 'INDIVIDUAL') {
        this.drawOneWorldVectorEmblem(doc, margin, brandStartY, 44);
        textLeftX = margin + 56;
      } else if (companyLogoPng) {
        doc
          .roundedRect(margin, brandStartY, 54, 44, 6)
          .lineWidth(0.75)
          .stroke('#cbd5e1');
        try {
          doc.image(companyLogoPng, margin + 4, brandStartY + 4, {
            fit: [46, 36],
            align: 'center',
            valign: 'center',
          });
        } catch {
          // fallback below if image buffer fails to decode
        }
        textLeftX = margin + 64;
      } else {
        // Fallback initials emblem when B2B partner hasn't uploaded a logo yet
        const initials = snapshot.brandName
          .split(/\s+/)
          .slice(0, 2)
          .map((w) => w[0]?.toUpperCase() || '')
          .join('') || 'OW';
        doc.roundedRect(margin, brandStartY, 44, 44, 8).fill(accentColor);
        doc
          .font('Helvetica-Bold')
          .fontSize(15)
          .fillColor('#ffffff')
          .text(initials, margin, brandStartY + 14, { width: 44, align: 'center' });
        textLeftX = margin + 56;
      }

      const leftColWidth = contentWidth * 0.61 - (textLeftX - margin);
      const rightColX = margin + contentWidth * 0.63;
      const rightColWidth = contentWidth * 0.37;

      // Role / Program Label pill
      doc
        .font('Helvetica-Bold')
        .fontSize(7.5)
        .fillColor(accentColor)
        .text(snapshot.headerRoleLabel, textLeftX, brandStartY, {
          width: leftColWidth,
        });

      doc
        .font('Helvetica-Bold')
        .fontSize(13.5)
        .fillColor('#0f172a')
        .text(snapshot.brandName, textLeftX, doc.y + 2, {
          width: leftColWidth,
        });

      if (snapshot.legalName && snapshot.legalName !== snapshot.brandName) {
        doc
          .font('Helvetica')
          .fontSize(8)
          .fillColor('#475569')
          .text(snapshot.legalName, textLeftX, doc.y + 1, { width: leftColWidth });
      }

      const addressParts = [
        snapshot.registeredAddress || snapshot.officeAddress,
        [snapshot.city, snapshot.state, snapshot.postalCode].filter(Boolean).join(', '),
        snapshot.country,
      ].filter(Boolean);

      if (addressParts.length > 0) {
        doc
          .font('Helvetica')
          .fontSize(7.5)
          .fillColor('#475569')
          .text(addressParts.join(' · '), textLeftX, doc.y + 2, {
            width: leftColWidth,
          });
      }

      const primaryContacts = [snapshot.contactEmail, snapshot.contactPhone].filter(Boolean);
      if (primaryContacts.length > 0) {
        doc
          .font('Helvetica')
          .fontSize(7.5)
          .fillColor('#334155')
          .text(primaryContacts.join('  |  '), textLeftX, doc.y + 2, {
            width: leftColWidth,
          });
      }
      if (snapshot.website) {
        doc
          .font('Helvetica')
          .fontSize(7.2)
          .fillColor('#475569')
          .text(snapshot.website, textLeftX, doc.y + 1, {
            width: leftColWidth,
            lineBreak: false,
            ellipsis: true,
          });
      }

      const regParts = [
        snapshot.registrationNumber ? `Reg: ${snapshot.registrationNumber}` : null,
        snapshot.gstNumber ? `GST: ${snapshot.gstNumber}` : null,
        snapshot.taxId ? `Tax ID: ${snapshot.taxId}` : null,
      ].filter(Boolean);
      if (isB2B && regParts.length > 0) {
        doc
          .font('Helvetica')
          .fontSize(7)
          .fillColor('#64748b')
          .text(regParts.join('  |  '), textLeftX, doc.y + 2, {
            width: leftColWidth,
          });
      }

      const leftEndY = doc.y;

      // Right PNR / Status Summary Card
      const statusBoxY = brandStartY;
      doc
        .roundedRect(rightColX, statusBoxY, rightColWidth, 68, 6)
        .fillAndStroke('#f8fafc', '#cbd5e1');

      // Confirmed badge
      doc.roundedRect(rightColX + 10, statusBoxY + 9, rightColWidth - 20, 15, 3).fill('#dcfce7');
      doc
        .font('Helvetica-Bold')
        .fontSize(7.5)
        .fillColor('#166534')
        .text('CONFIRMED & TICKETED', rightColX + 10, statusBoxY + 13, {
          width: rightColWidth - 20,
          align: 'center',
        });

      doc
        .font('Helvetica')
        .fontSize(7)
        .fillColor('#64748b')
        .text('AIRLINE PNR', rightColX + 12, statusBoxY + 30);
      const pnrDisplay = booking.tboReturnPnr
        ? `${booking.tboPnr || '-'} / ${booking.tboReturnPnr}`
        : booking.tboPnr || '-';
      doc
        .font('Helvetica-Bold')
        .fontSize(booking.tboReturnPnr ? 10 : 13)
        .fillColor('#0f172a')
        .text(pnrDisplay, rightColX + 12, statusBoxY + 39);

      const issuedDt = this.formatDateTime(
        booking.ticketIssuedAt || booking.tickets?.[0]?.issueDate || booking.createdAt,
      );
      doc
        .font('Helvetica')
        .fontSize(7)
        .fillColor('#64748b')
        .text('BOOKING REF', rightColX + rightColWidth / 2, statusBoxY + 30, {
          width: rightColWidth / 2 - 12,
          align: 'right',
        });
      doc
        .font('Helvetica-Bold')
        .fontSize(8)
        .fillColor('#0f172a')
        .text(booking.bookingReference, rightColX + rightColWidth / 2 - 10, statusBoxY + 39, {
          width: rightColWidth / 2 - 2,
          align: 'right',
        });
      doc
        .font('Helvetica')
        .fontSize(7)
        .fillColor('#475569')
        .text(`Issued: ${issuedDt.date}`, rightColX + 12, statusBoxY + 55, {
          width: rightColWidth - 24,
          align: 'right',
        });

      let cursorY = Math.max(leftEndY, statusBoxY + 68) + 14;

      // Divider
      doc
        .moveTo(margin, cursorY)
        .lineTo(margin + contentWidth, cursorY)
        .lineWidth(0.75)
        .stroke('#e2e8f0');
      cursorY += 12;

      // -----------------------------------------------------------------------
      // 2. BOOKING & TRAVELER CONTACT STRIP
      // -----------------------------------------------------------------------
      const leadPassenger = booking.passengers?.[0];
      const contactEmail = booking.contactEmail || leadPassenger?.email || '-';
      const contactPhone = booking.contactPhone || leadPassenger?.contactNumber || '-';
      const bookedOn = this.formatDateTime(booking.createdAt).date;

      doc
        .roundedRect(margin, cursorY, contentWidth, 38, 5)
        .fillAndStroke('#f8fafc', '#e2e8f0');

      const isRoundTripBooking = Boolean(
        booking.returnDate ||
          booking.tboReturnPnr ||
          (Array.isArray(booking.segments) && booking.segments.some((s: any) => s.tripIndicator === 2)),
      );
      const stripCols = [
        {
          label: 'ROUTE',
          val: isRoundTripBooking
            ? `${booking.origin} <-> ${booking.destination}`
            : `${booking.origin} -> ${booking.destination}`,
          width: 88,
        },
        { label: 'ISSUED DATE', val: issuedDt.date, width: 96 },
        { label: 'PASSENGER CONTACT EMAIL', val: contactEmail, width: 215 },
        { label: 'CONTACT MOBILE', val: contactPhone, width: contentWidth - 20 - 88 - 96 - 215 },
      ];
      let stripX = margin + 10;
      stripCols.forEach((col) => {
        const usableW = col.width - 8;
        doc
          .font('Helvetica-Bold')
          .fontSize(6.5)
          .fillColor('#64748b')
          .text(col.label, stripX, cursorY + 8, { width: usableW, lineBreak: false });
        doc
          .font('Helvetica-Bold')
          .fontSize(8.5)
          .fillColor('#0f172a')
          .text(col.val, stripX, cursorY + 19, {
            width: usableW,
            lineBreak: false,
            ellipsis: true,
          });
        stripX += col.width;
      });
      void bookedOn;

      cursorY += 50;
      doc.y = cursorY;

      // -----------------------------------------------------------------------
      // 3. FLIGHT ITINERARY & SEGMENTS
      // -----------------------------------------------------------------------
      doc
        .font('Helvetica-Bold')
        .fontSize(10)
        .fillColor('#0f172a')
        .text('FLIGHT ITINERARY', margin, doc.y);
      doc.y += 6;

      const segments = Array.isArray(booking.segments) ? booking.segments : [];
      for (let i = 0; i < segments.length; i++) {
        const seg = segments[i];
        const prevSeg = i > 0 ? segments[i - 1] : null;
        const segTripInd = Number(seg.tripIndicator || 1);
        const prevTripInd = prevSeg ? Number(prevSeg.tripIndicator || 1) : null;
        if (isRoundTripBooking && (i === 0 || (prevTripInd !== null && segTripInd !== prevTripInd))) {
          ensureSpace(24);
          doc
            .font('Helvetica-Bold')
            .fontSize(8)
            .fillColor(accentColor)
            .text(segTripInd === 2 ? 'RETURN JOURNEY' : 'OUTBOUND JOURNEY', margin, doc.y);
          doc.y += 4;
        }
        ensureSpace(108);

        const segTop = doc.y;
        const cardH = 82;
        doc
          .roundedRect(margin, segTop, contentWidth, cardH, 6)
          .fillAndStroke('#ffffff', '#cbd5e1');

        // Header strip inside segment card
        doc.rect(margin + 1, segTop + 1, contentWidth - 2, 24).fill('#f1f5f9');

        const logoBuf = airlineLogos.get((seg.airlineCode || '').toUpperCase()) || null;
        if (logoBuf) {
          try {
            doc.image(logoBuf, margin + 10, segTop + 5, {
              fit: [20, 16],
              align: 'center',
              valign: 'center',
            });
          } catch {
            // fallback handled cleanly below
          }
        } else {
          doc.roundedRect(margin + 10, segTop + 5, 22, 16, 3).fill(accentColor);
          doc
            .font('Helvetica-Bold')
            .fontSize(7)
            .fillColor('#ffffff')
            .text((seg.airlineCode || 'FL').toUpperCase(), margin + 10, segTop + 9, {
              width: 22,
              align: 'center',
            });
        }

        doc
          .font('Helvetica-Bold')
          .fontSize(9)
          .fillColor('#0f172a')
          .text(
            `${seg.airlineName || seg.airlineCode} (${seg.airlineCode})  ·  ${seg.flightNumber}`,
            margin + 38,
            segTop + 8,
            { width: 270 },
          );

        const metaText = [
          seg.craft ? `Aircraft: ${seg.craft}` : null,
          seg.cabinClass ? `Class: ${seg.cabinClass}` : 'Class: ECONOMY',
        ]
          .filter(Boolean)
          .join('  |  ');

        doc
          .font('Helvetica')
          .fontSize(7.5)
          .fillColor('#475569')
          .text(metaText, margin + 310, segTop + 8, {
            width: contentWidth - 322,
            align: 'right',
          });

        // Departure -> Duration -> Arrival
        const dep = this.formatDateTime(seg.departureTime);
        const arr = this.formatDateTime(seg.arrivalTime);
        const bodyY = segTop + 32;

        // Origin
        doc
          .font('Helvetica-Bold')
          .fontSize(15)
          .fillColor('#0f172a')
          .text(`${seg.originAirport}  ${dep.time}`, margin + 12, bodyY);
        doc
          .font('Helvetica')
          .fontSize(7.5)
          .fillColor('#475569')
          .text(
            `${dep.date}${seg.originTerminal ? `  ·  Terminal ${seg.originTerminal}` : ''}`,
            margin + 12,
            bodyY + 18,
          );

        // Middle Duration + arrow
        const midX = margin + contentWidth * 0.36;
        const midW = contentWidth * 0.28;
        doc
          .font('Helvetica-Bold')
          .fontSize(8)
          .fillColor('#334155')
          .text(this.formatDuration(seg.durationMinutes), midX, bodyY + 2, {
            width: midW,
            align: 'center',
          });
        doc
          .moveTo(midX + 18, bodyY + 14)
          .lineTo(midX + midW - 18, bodyY + 14)
          .lineWidth(1)
          .stroke('#94a3b8');
        doc
          .font('Helvetica')
          .fontSize(7)
          .fillColor('#64748b')
          .text(
            seg.baggageAllowance ? `Check-in: ${seg.baggageAllowance}` : 'Check-in: Standard',
            midX,
            bodyY + 18,
            { width: midW, align: 'center' },
          );

        // Destination
        const arrX = margin + contentWidth * 0.66;
        const arrW = contentWidth * 0.34 - 12;
        doc
          .font('Helvetica-Bold')
          .fontSize(15)
          .fillColor('#0f172a')
          .text(`${seg.destinationAirport}  ${arr.time}`, arrX, bodyY, {
            width: arrW,
            align: 'right',
          });
        doc
          .font('Helvetica')
          .fontSize(7.5)
          .fillColor('#475569')
          .text(
            `${arr.date}${seg.destinationTerminal ? `  ·  Terminal ${seg.destinationTerminal}` : ''}`,
            arrX,
            bodyY + 18,
            { width: arrW, align: 'right' },
          );

        // Cabin baggage footer inside segment
        if (seg.cabinBaggage) {
          doc
            .font('Helvetica')
            .fontSize(7)
            .fillColor('#64748b')
            .text(`Cabin Baggage: ${seg.cabinBaggage}`, margin + 12, segTop + 69);
        }

        doc.y = segTop + cardH + 6;

        // Connection / Layover pill ONLY between connecting segments of the same journey leg
        if (i < segments.length - 1) {
          const nextSeg = segments[i + 1];
          const sameLeg = Number(nextSeg.tripIndicator || 1) === Number(seg.tripIndicator || 1);
          if (sameLeg) {
            const layoverMins = Math.max(
              0,
              Math.round(
                (new Date(nextSeg.departureTime).getTime() -
                  new Date(seg.arrivalTime).getTime()) /
                  60000,
              ),
            );
            doc
              .roundedRect(margin + 40, doc.y, contentWidth - 80, 16, 4)
              .fill('#fef3c7');
            doc
              .font('Helvetica-Bold')
              .fontSize(7.5)
              .fillColor('#92400e')
              .text(
                `LAYOVER AT ${seg.destinationAirport}${layoverMins > 0 ? `  ·  ${this.formatDuration(layoverMins)} connection` : ''}`,
                margin + 40,
                doc.y + 4,
                { width: contentWidth - 80, align: 'center' },
              );
            doc.y += 22;
          } else {
            doc.y += 4;
          }
        }
      }

      doc.y += 8;

      // -----------------------------------------------------------------------
      // 4. PASSENGERS & ISSUED E-TICKET NUMBERS
      // -----------------------------------------------------------------------
      ensureSpace(95);
      doc
        .font('Helvetica-Bold')
        .fontSize(10)
        .fillColor('#0f172a')
        .text('PASSENGERS & E-TICKET DETAILS', margin, doc.y);
      doc.y += 6;

      const ticketsByPassenger = new Map<string, any[]>();
      for (const t of booking.tickets || []) {
        const list = ticketsByPassenger.get(t.passengerId) || [];
        list.push(t);
        ticketsByPassenger.set(t.passengerId, list);
      }

      const tableTop = doc.y;
      doc.rect(margin, tableTop, contentWidth, 20).fill('#0f172a');
      doc
        .font('Helvetica-Bold')
        .fontSize(7.5)
        .fillColor('#ffffff')
        .text('PASSENGER NAME', margin + 10, tableTop + 6, { width: 190 })
        .text('TYPE', margin + 210, tableTop + 6, { width: 65 })
        .text('E-TICKET NUMBER', margin + 280, tableTop + 6, { width: 145 })
        .text('STATUS', margin + 430, tableTop + 6, { width: 83, align: 'right' });

      doc.y = tableTop + 20;

      const passengers = booking.passengers || [];
      passengers.forEach((p: any, idx: number) => {
        ensureSpace(26);
        const rowY = doc.y;
        const rowH = 22;
        doc
          .rect(margin, rowY, contentWidth, rowH)
          .fillAndStroke(idx % 2 === 0 ? '#ffffff' : '#f8fafc', '#e2e8f0');

        const paxTickets = ticketsByPassenger.get(p.id) || [];
        const ticket = paxTickets[0] || booking.tickets?.[idx];
        const ticketText =
          paxTickets.length > 1
            ? paxTickets.map((t: any) => t.ticketNumber).join(' / ')
            : ticket?.ticketNumber || booking.tboPnr || '-';
        const fullName = `${p.title ? `${p.title} ` : ''}${p.firstName} ${p.lastName}`.toUpperCase();

        doc
          .font('Helvetica-Bold')
          .fontSize(8.5)
          .fillColor('#0f172a')
          .text(fullName, margin + 10, rowY + 7, { width: 190, ellipsis: true });
        doc
          .font('Helvetica')
          .fontSize(8)
          .fillColor('#334155')
          .text(p.type || 'ADULT', margin + 210, rowY + 7, { width: 65 });
        doc
          .font('Helvetica-Bold')
          .fontSize(8)
          .fillColor('#0f172a')
          .text(ticketText, margin + 280, rowY + 7, {
            width: 145,
            ellipsis: true,
          });
        doc
          .font('Helvetica-Bold')
          .fontSize(8)
          .fillColor('#15803d')
          .text(ticket?.status || 'ISSUED', margin + 430, rowY + 7, {
            width: 83,
            align: 'right',
          });

        doc.y = rowY + rowH;
      });

      doc.y += 14;

      // -----------------------------------------------------------------------
      // 5. CUSTOMER-FACING FARE SUMMARY (NO PROVIDER BASE / MARKUP / PROFIT!)
      // -----------------------------------------------------------------------
      ensureSpace(115);
      const totalSelling =
        Math.round(
          Number(booking.priceBreakdown?.totalSellingPrice ?? booking.totalSellingPrice ?? 0) * 100,
        ) / 100;
      const taxesAndFees =
        Math.round(
          (Number(booking.priceBreakdown?.taxes ?? booking.totalTax ?? 0) +
            Number(booking.priceBreakdown?.providerCharges ?? 0)) *
            100,
        ) / 100;
      const customerAirfare = Math.max(
        0,
        Math.round((totalSelling - taxesAndFees) * 100) / 100,
      );
      const currency = booking.currency || booking.priceBreakdown?.currency || 'INR';

      const paymentRecord = booking.payments?.[0];
      const paymentMethodLabel =
        paymentRecord?.paymentMethod === 'BUSINESS_WALLET'
          ? 'Corporate / Agency Wallet'
          : paymentRecord?.paymentMethod === 'RAZORPAY'
            ? 'Online Checkout (Razorpay)'
            : snapshot.accountType === 'INDIVIDUAL'
              ? 'Online Card / UPI Checkout'
              : 'Account Travel Wallet';

      const fareBoxTop = doc.y;
      doc
        .roundedRect(margin, fareBoxTop, contentWidth, 88, 6)
        .fillAndStroke('#f8fafc', '#cbd5e1');

      doc
        .font('Helvetica-Bold')
        .fontSize(9.5)
        .fillColor('#0f172a')
        .text('FARE & PAYMENT SUMMARY', margin + 12, fareBoxTop + 10);

      doc
        .font('Helvetica')
        .fontSize(8.5)
        .fillColor('#334155')
        .text('Airfare (Base + Fare Charges)', margin + 12, fareBoxTop + 28)
        .text(this.formatMoney(customerAirfare, currency), margin + 300, fareBoxTop + 28, {
          width: contentWidth - 312,
          align: 'right',
        });

      doc
        .text('Taxes, Airport & Statutory Fees', margin + 12, fareBoxTop + 43)
        .text(this.formatMoney(taxesAndFees, currency), margin + 300, fareBoxTop + 43, {
          width: contentWidth - 312,
          align: 'right',
        });

      doc
        .moveTo(margin + 12, fareBoxTop + 58)
        .lineTo(margin + contentWidth - 12, fareBoxTop + 58)
        .lineWidth(0.6)
        .stroke('#cbd5e1');

      doc
        .font('Helvetica-Bold')
        .fontSize(10.5)
        .fillColor('#0f172a')
        .text('Total Amount Paid', margin + 12, fareBoxTop + 65)
        .text(this.formatMoney(totalSelling, currency), margin + 300, fareBoxTop + 65, {
          width: contentWidth - 312,
          align: 'right',
        });

      doc
        .font('Helvetica')
        .fontSize(7.5)
        .fillColor('#64748b')
        .text(`Payment Settlement: ${paymentMethodLabel}  ·  Status: SETTLED`, margin + 12, fareBoxTop + 76);

      doc.y = fareBoxTop + 100;

      // -----------------------------------------------------------------------
      // 6. IMPORTANT TRAVEL INFORMATION
      // -----------------------------------------------------------------------
      ensureSpace(78);
      doc
        .font('Helvetica-Bold')
        .fontSize(8.5)
        .fillColor('#0f172a')
        .text('IMPORTANT TRAVEL INFORMATION', margin, doc.y);
      doc.y += 4;

      const notes = [
        '1. Check-in counters typically open 3 hours prior and close 60 minutes before departure for domestic flights (90 minutes for international flights).',
        '2. All passengers must carry a valid government-issued photo ID (or passport/visa for international sectors) matching the name on this e-ticket.',
        '3. Verify terminal numbers and gate assignments at the airport display board upon arrival as airlines may adjust terminal operations.',
        '4. Date changes, cancellations, and baggage upgrades remain subject to airline fare rules and applicable carrier surcharges.',
      ];

      doc.font('Helvetica').fontSize(7.5).fillColor('#475569');
      for (const note of notes) {
        doc.text(note, margin, doc.y, { width: contentWidth, lineGap: 1.5 });
      }

      // -----------------------------------------------------------------------
      // 7. FOOTER ON EVERY PAGE (SECONDARY PLATFORM ATTRIBUTION FOR B2B)
      // -----------------------------------------------------------------------
      const pageRange = doc.bufferedPageRange();
      for (let i = pageRange.start; i < pageRange.start + pageRange.count; i++) {
        doc.switchToPage(i);
        const savedBottomMargin = doc.page.margins.bottom;
        doc.page.margins.bottom = 0;
        const footerY = doc.page.height - 28;

        doc
          .moveTo(margin, footerY - 6)
          .lineTo(margin + contentWidth, footerY - 6)
          .lineWidth(0.5)
          .stroke('#e2e8f0');

        const footerLeft = isB2B
          ? `Issued on behalf of ${snapshot.brandName} · Platform & Fulfillment Technology Partner: ONE WORLD TOURS AND TRAVEL`
          : `Issued by ONE WORLD TOURS AND TRAVEL · Electronic Ticket Receipt (${booking.bookingReference})`;

        doc
          .font('Helvetica')
          .fontSize(7)
          .fillColor('#64748b')
          .text(footerLeft, margin, footerY, {
            width: contentWidth - 75,
            lineBreak: false,
            ellipsis: true,
          });

        doc
          .font('Helvetica')
          .fontSize(7)
          .fillColor('#64748b')
          .text(
            `Page ${i + 1} of ${pageRange.count}`,
            margin + contentWidth - 70,
            footerY,
            { width: 70, align: 'right', lineBreak: false },
          );
        doc.page.margins.bottom = savedBottomMargin;
      }

      doc.end();
    });
  }
}
