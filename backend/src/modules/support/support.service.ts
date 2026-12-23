import {
  Injectable,
  BadRequestException,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';

@Injectable()
export class SupportService {
  constructor(private readonly prisma: PrismaService) {}

  async createTicket(
    user: any,
    dto: { subject: string; priority?: string; bookingReference?: string },
  ) {
    const subject = (dto.subject || '').trim();
    if (subject.length < 5 || subject.length > 200) {
      throw new BadRequestException('Support ticket subject must be between 5 and 200 characters.');
    }

    if (!user.customerId) {
      throw new ForbiddenException('Customer profile is required to raise a support ticket.');
    }

    let bookingId: string | null = null;
    if (dto.bookingReference?.trim()) {
      const booking = await this.prisma.booking.findFirst({
        where: {
          bookingReference: dto.bookingReference.trim(),
          OR: [
            { customerId: user.customerId },
            ...(user.businessAccountId ? [{ businessAccountId: user.businessAccountId }] : []),
          ],
        },
        select: { id: true },
      });
      if (!booking) {
        throw new NotFoundException('Referenced booking not found for your account.');
      }
      bookingId = booking.id;
    }

    const allowedPriorities = ['LOW', 'NORMAL', 'HIGH', 'URGENT'];
    const priority = allowedPriorities.includes((dto.priority || 'NORMAL').toUpperCase())
      ? (dto.priority || 'NORMAL').toUpperCase()
      : 'NORMAL';

    const ticket = await this.prisma.supportTicket.create({
      data: {
        customerId: user.customerId,
        bookingId,
        subject,
        priority,
        status: 'OPEN',
      },
      include: {
        booking: { select: { bookingReference: true, origin: true, destination: true } },
      },
    });

    return ticket;
  }

  async listTickets(user: any) {
    if (user.role === 'SUPER_ADMIN') {
      return this.prisma.supportTicket.findMany({
        orderBy: { createdAt: 'desc' },
        take: 100,
        include: {
          customer: {
            select: { firstName: true, lastName: true, phone: true, user: { select: { email: true } } },
          },
          booking: { select: { bookingReference: true, origin: true, destination: true } },
        },
      });
    }

    if (!user.customerId) {
      return [];
    }

    return this.prisma.supportTicket.findMany({
      where: { customerId: user.customerId },
      orderBy: { createdAt: 'desc' },
      include: {
        booking: { select: { bookingReference: true, origin: true, destination: true } },
      },
    });
  }

  async updateTicketStatus(ticketId: string, status: string, adminUserId: string) {
    const allowedStatuses = ['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'];
    const normalized = (status || '').toUpperCase();
    if (!allowedStatuses.includes(normalized)) {
      throw new BadRequestException(`Invalid ticket status. Must be one of: ${allowedStatuses.join(', ')}`);
    }

    const existing = await this.prisma.supportTicket.findUnique({ where: { id: ticketId } });
    if (!existing) {
      throw new NotFoundException('Support ticket not found.');
    }

    const updated = await this.prisma.supportTicket.update({
      where: { id: ticketId },
      data: { status: normalized },
    });

    await this.prisma.auditLog
      ?.create({
        data: {
          userId: adminUserId,
          action: 'SUPPORT_TICKET_STATUS_UPDATED',
          entityName: 'SupportTicket',
          entityId: ticketId,
          details: { fromStatus: existing.status, toStatus: normalized },
        },
      })
      .catch(() => null);

    return updated;
  }
}
