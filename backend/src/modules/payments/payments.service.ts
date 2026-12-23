import { Injectable, BadRequestException, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { FinancialLedgerService } from '../financial-ledger/financial-ledger.service';
import { PaymentStatus } from '../../common/types';

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly ledgerService: FinancialLedgerService,
  ) {}

  /**
   * Initialize a payment record in INITIATED status
   */
  async createPaymentOrder(
    tx: Prisma.TransactionClient,
    bookingId: string,
    amount: number,
    currency = 'INR',
    paymentMethod = 'ONLINE_GATEWAY',
  ) {
    const gatewayOrderId = `ORD-${Date.now().toString(36).toUpperCase()}-${Math.floor(
      1000 + Math.random() * 9000,
    )}`;

    const payment = await tx.payment.create({
      data: {
        bookingId,
        gatewayOrderId,
        amount: new Prisma.Decimal(amount),
        currency,
        status: PaymentStatus.INITIATED,
        paymentMethod,
      },
    });

    this.logger.log(`Initialized payment order ${gatewayOrderId} for booking ${bookingId}`);
    return payment;
  }

  /**
   * Complete payment verification and write clearing ledger transaction
   */
  async settlePayment(
    tx: Prisma.TransactionClient,
    paymentId: string,
    gatewayPaymentId: string,
    amount: number,
    rawPayload?: any,
  ) {
    const payment = await tx.payment.update({
      where: { id: paymentId },
      data: {
        gatewayPaymentId,
        status: PaymentStatus.SUCCESS,
        rawPayload: rawPayload ? (rawPayload as any) : undefined,
      },
    });

    // Post double-entry accounting entry:
    // Debit 1003-GATEWAY-CLEARING, Credit 2001-LIAB-UNALLOCATED
    await this.ledgerService.recordTransaction(
      tx,
      `TX-PAY-${payment.gatewayOrderId}`,
      `Customer online payment receipt for order ${payment.gatewayOrderId}`,
      [
        { accountCode: '1003-GATEWAY-CLEARING', entryType: 'DEBIT', amount },
        { accountCode: '2001-LIAB-UNALLOCATED', entryType: 'CREDIT', amount },
      ],
    );

    this.logger.log(`Settled payment ${gatewayPaymentId} for booking ${payment.bookingId}`);
    return payment;
  }

  /**
   * Idempotent webhook event processor backed by PaymentWebhookEvent unique eventId.
   * Ensures duplicate payment gateway webhook deliveries are never processed twice.
   */
  async processWebhookEvent(params: {
    eventId: string;
    eventType: string;
    provider: string;
    payload: Record<string, any>;
  }) {
    const { eventId, eventType, provider, payload } = params;
    if (!eventId?.trim()) {
      throw new BadRequestException('Webhook eventId is required for idempotency.');
    }

    const existing = await this.prisma.paymentWebhookEvent.findUnique({
      where: { eventId },
    });

    if (existing?.processed) {
      this.logger.log(`Duplicate webhook event ${eventId} ignored idempotently.`);
      return {
        eventId,
        duplicate: true,
        processed: true,
      };
    }

    const record =
      existing ||
      (await this.prisma.paymentWebhookEvent.create({
        data: {
          eventId,
          eventType,
          provider,
          payload: payload as any,
          processed: false,
        },
      }));

    try {
      const orderId = payload?.gatewayOrderId || payload?.order_id;
      const gatewayPaymentId = payload?.gatewayPaymentId || payload?.payment_id;

      if (eventType === 'payment.captured' && orderId) {
        await this.prisma.$transaction(async (tx) => {
          const payment = await tx.payment.findUnique({
            where: { gatewayOrderId: orderId },
          });
          if (payment && payment.status !== PaymentStatus.SUCCESS) {
            await this.settlePayment(
              tx,
              payment.id,
              gatewayPaymentId || `WH-${eventId}`,
              Number(payment.amount),
              payload,
            );
          }
          await tx.paymentWebhookEvent.update({
            where: { id: record.id },
            data: { processed: true, processedAt: new Date() },
          });
        });
      } else if (eventType === 'payment.failed' && orderId) {
        await this.prisma.$transaction(async (tx) => {
          const payment = await tx.payment.findUnique({
            where: { gatewayOrderId: orderId },
          });
          if (payment && payment.status === PaymentStatus.INITIATED) {
            await tx.payment.update({
              where: { id: payment.id },
              data: { status: PaymentStatus.FAILED, rawPayload: payload as any },
            });
          }
          await tx.paymentWebhookEvent.update({
            where: { id: record.id },
            data: { processed: true, processedAt: new Date() },
          });
        });
      } else if (eventType === 'refund.processed' && payload?.gatewayRefundId) {
        await this.prisma.$transaction(async (tx) => {
          const refund = await tx.refund.findFirst({
            where: { gatewayRefundId: String(payload.gatewayRefundId) },
          });
          if (refund && refund.status !== 'COMPLETED') {
            const txRef =
              refund.ledgerTransactionRef ||
              `TX-REFUND-WH-${refund.id.slice(0, 8).toUpperCase()}`;

            if (!refund.ledgerTransactionRef) {
              await this.ledgerService.recordTransaction(
                tx,
                txRef,
                `Verified online gateway refund completed (${refund.reference || refund.id}) for booking ${refund.bookingId}`,
                [
                  { accountCode: '2001-LIAB-UNALLOCATED', entryType: 'DEBIT', amount: Number(refund.amount) },
                  { accountCode: '1003-GATEWAY-CLEARING', entryType: 'CREDIT', amount: Number(refund.amount) },
                ],
              );
            }

            await tx.refund.update({
              where: { id: refund.id },
              data: {
                status: 'COMPLETED',
                ledgerTransactionRef: txRef,
                processedAt: new Date(),
                rawGatewayResponse: payload as any,
              },
            });

            if (refund.paymentId) {
              await tx.payment.update({
                where: { id: refund.paymentId },
                data: { status: PaymentStatus.REFUNDED },
              });
            }
          }

          await tx.paymentWebhookEvent.update({
            where: { id: record.id },
            data: { processed: true, processedAt: new Date() },
          });
        });
      } else if (eventType === 'refund.failed' && payload?.gatewayRefundId) {
        await this.prisma.$transaction(async (tx) => {
          const refund = await tx.refund.findFirst({
            where: { gatewayRefundId: String(payload.gatewayRefundId) },
          });
          if (refund && refund.status !== 'COMPLETED') {
            await tx.refund.update({
              where: { id: refund.id },
              data: {
                status: 'FAILED',
                rawGatewayResponse: payload as any,
              },
            });
          }
          await tx.paymentWebhookEvent.update({
            where: { id: record.id },
            data: { processed: true, processedAt: new Date() },
          });
        });
      } else {
        await this.prisma.paymentWebhookEvent.update({
          where: { id: record.id },
          data: { processed: true, processedAt: new Date() },
        });
      }

      return {
        eventId,
        duplicate: false,
        processed: true,
      };
    } catch (err: any) {
      await this.prisma.paymentWebhookEvent.update({
        where: { id: record.id },
        data: { error: err?.message || 'Webhook processing error' },
      });
      throw err;
    }
  }

  /**
   * Process an online payment refund atomically with balanced double-entry reversal.
   */
  async processOnlineRefund(params: {
    bookingId: string;
    paymentId: string;
    amount: number;
    reason: string;
    approvedByUserId?: string;
  }) {
    if (params.amount <= 0) {
      throw new BadRequestException('Refund amount must be strictly positive.');
    }

    return this.prisma.$transaction(async (tx) => {
      const payment = await tx.payment.findUnique({
        where: { id: params.paymentId },
      });

      if (!payment || payment.bookingId !== params.bookingId) {
        throw new BadRequestException('Payment record does not match the specified booking.');
      }

      if (payment.status === PaymentStatus.REFUNDED) {
        throw new BadRequestException('This payment has already been refunded.');
      }

      if (params.amount > Number(payment.amount)) {
        throw new BadRequestException('Refund amount cannot exceed original payment amount.');
      }

      const refund = await tx.refund.create({
        data: {
          bookingId: params.bookingId,
          paymentId: params.paymentId,
          amount: new Prisma.Decimal(params.amount),
          currency: payment.currency,
          status: 'COMPLETED',
          reason: params.reason,
          approvedByUserId: params.approvedByUserId || null,
          processedAt: new Date(),
        },
      });

      await tx.payment.update({
        where: { id: payment.id },
        data: { status: PaymentStatus.REFUNDED },
      });

      await this.ledgerService.recordTransaction(
        tx,
        `TX-REFUND-PAY-${refund.id.slice(0, 8).toUpperCase()}`,
        `Online gateway refund (${params.reason}) for booking ${params.bookingId}`,
        [
          { accountCode: '2001-LIAB-UNALLOCATED', entryType: 'DEBIT', amount: params.amount },
          { accountCode: '1003-GATEWAY-CLEARING', entryType: 'CREDIT', amount: params.amount },
        ],
      );

      return refund;
    });
  }
}
