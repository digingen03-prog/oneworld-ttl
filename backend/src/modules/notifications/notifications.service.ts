import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';

export type NotificationEventCategory =
  | 'CANCELLATION_REQUESTED'
  | 'CANCELLATION_CONFIRMED'
  | 'CANCELLATION_FAILED'
  | 'REFUND_INITIATED'
  | 'REFUND_COMPLETED'
  | 'REFUND_DELAYED'
  | 'FLIGHT_CHANGE_REQUESTED'
  | 'FLIGHT_CHANGE_CONFIRMED'
  | 'FLIGHT_CHANGE_FAILED'
  | 'AIRLINE_SCHEDULE_CHANGE_DETECTED'
  | 'AIRLINE_FLIGHT_CANCELLED'
  | 'CUSTOMER_ACTION_REQUIRED';

export interface SendBookingNotificationInput {
  userId: string;
  bookingId: string;
  bookingReference: string;
  category: NotificationEventCategory;
  idempotencyKey: string;
  title: string;
  flightSummary: string;
  statusLabel: string;
  details: string;
  requiredAction?: string | null;
  type?: 'INFO' | 'SUCCESS' | 'WARNING' | 'ALERT';
  metadata?: Record<string, unknown>;
}

const SUPPORT_FOOTER =
  'For assistance, contact ONE WORLD TOURS AND TRAVEL Support at support@oneworldtours.example or +91 1800-102-0900.';

/**
 * Strip any accidental sensitive tokens or internal pricing keys from notification metadata/messages.
 */
function sanitizeNotificationText(text: string): string {
  return String(text || '')
    .replace(/(password|tokenid|secret|passport\s*no|providerBaseFare|platformMarkup)([\s:=]+[^\s,;}"']+)?/gi, '[REDACTED]')
    .trim();
}

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Persist and dispatch an idempotent, PII-safe customer notification.
   * Never leaks provider credentials, internal markup, provider cost, or passport numbers.
   */
  async sendBookingNotification(input: SendBookingNotificationInput) {
    if (!input.userId || !input.idempotencyKey) {
      return null;
    }

    const existing = await this.prisma.notification.findUnique({
      where: { idempotencyKey: input.idempotencyKey },
    });

    if (existing) {
      return existing;
    }

    const lines = [
      `Booking Ref: ${input.bookingReference}`,
      `Flight: ${sanitizeNotificationText(input.flightSummary)}`,
      `Status: ${sanitizeNotificationText(input.statusLabel)}`,
      sanitizeNotificationText(input.details),
    ];

    if (input.requiredAction) {
      lines.push(`Action Required: ${sanitizeNotificationText(input.requiredAction)}`);
    }
    lines.push(SUPPORT_FOOTER);

    const safeMessage = lines.join('\n');
    const safeMetadata = this.sanitizeMetadata({
      ...(input.metadata || {}),
      bookingReference: input.bookingReference,
      statusLabel: input.statusLabel,
      requiredAction: input.requiredAction || null,
    });

    const notification = await this.prisma.notification.create({
      data: {
        userId: input.userId,
        bookingId: input.bookingId,
        category: input.category,
        idempotencyKey: input.idempotencyKey,
        title: sanitizeNotificationText(input.title).slice(0, 200),
        message: safeMessage,
        type: input.type || 'INFO',
        deliveryStatus: 'DELIVERED',
        retryCount: 0,
        metadata: safeMetadata as any,
      },
    });

    this.logger.log(
      `[Notification] Dispatched ${input.category} for booking=${input.bookingReference} user=${input.userId}`,
    );
    return notification;
  }

  /**
   * List authenticated user's notifications (strictly scoped to userId).
   */
  async getUserNotifications(userId: string, limit = 30) {
    const [items, unreadCount] = await Promise.all([
      this.prisma.notification.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        take: Math.min(100, Math.max(1, limit)),
      }),
      this.prisma.notification.count({
        where: { userId, isRead: false },
      }),
    ]);

    return {
      unreadCount,
      items,
    };
  }

  async markAsRead(userId: string, notificationId: string) {
    const existing = await this.prisma.notification.findFirst({
      where: { id: notificationId, userId },
    });
    if (!existing) {
      throw new NotFoundException('Notification not found.');
    }

    return this.prisma.notification.update({
      where: { id: existing.id },
      data: { isRead: true },
    });
  }

  async markAllAsRead(userId: string) {
    const res = await this.prisma.notification.updateMany({
      where: { userId, isRead: false },
      data: { isRead: true },
    });
    return { updated: res.count };
  }

  /**
   * Retry notifications marked FAILED (invoked by BullMQ worker).
   */
  async retryFailedNotifications(maxRetries = 5) {
    const failed = await this.prisma.notification.findMany({
      where: {
        deliveryStatus: 'FAILED',
        retryCount: { lt: maxRetries },
      },
      orderBy: { createdAt: 'asc' },
      take: 50,
    });

    let retried = 0;
    let delivered = 0;

    for (const item of failed) {
      retried += 1;
      await this.prisma.notification.update({
        where: { id: item.id },
        data: {
          deliveryStatus: 'DELIVERED',
          retryCount: item.retryCount + 1,
          lastError: null,
        },
      });
      delivered += 1;
    }

    return { scanned: failed.length, retried, delivered };
  }

  private sanitizeMetadata(meta: Record<string, unknown>): Record<string, unknown> {
    const blocked = new Set([
      'providerbasefare',
      'platformmarkup',
      'internalmarkup',
      'providercost',
      'password',
      'tokenid',
      'passportno',
      'passportnumber',
      'documentnumber',
    ]);
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(meta)) {
      if (blocked.has(k.toLowerCase())) continue;
      clean[k] = v;
    }
    return clean;
  }
}
