import { z } from 'zod';
import { PrismaClient } from '../../generated/prisma/index.js';
import { createPaymentIntentSchema, processPaymentSchema, createPaymentRecordSchema, refundPaymentSchema, } from './validators.js';
import { createBookingPaymentIntent, processPayment, createPaymentRecord, getPaymentById, getPaymentsByBooking, handlePaymentFailure, } from '../services/paymentService.js';
import { createRefund } from '../services/stripeService.js';
import { BadRequest, NotFound } from '../utils/errors.js';
import logger from '../utils/logger.js';
const prisma = new PrismaClient();
/**
 * Create a Stripe PaymentIntent for a booking
 * POST /api/bookings/:id/create-payment-intent
 */
export async function createPaymentIntentController(req, res) {
    try {
        if (!req.user) {
            return res.status(401).json({ message: 'Unauthorized' });
        }
        const { id: bookingId } = req.params;
        if (!bookingId) {
            return res.status(400).json({
                message: 'Booking ID is required',
            });
        }
        const payload = createPaymentIntentSchema.parse({
            booking_id: bookingId,
            ...req.body,
        });
        const result = await createBookingPaymentIntent({
            bookingId: payload.booking_id,
            amount: payload.amount,
            currency: payload.currency,
        }, req.user.id, req.user.role);
        return res.status(200).json({
            message: 'Payment intent created successfully',
            paymentIntentId: result.paymentIntentId,
            clientSecret: result.clientSecret,
            amount: result.amount,
        });
    }
    catch (err) {
        if (err.name === 'ZodError') {
            return res.status(400).json({
                message: 'Validation error',
                errors: err.errors,
            });
        }
        if (err.message === 'Booking not found') {
            return res.status(404).json({
                message: err.message,
            });
        }
        if (err.message === 'Access denied' || err.message === 'Forbidden') {
            return res.status(403).json({
                message: err.message,
            });
        }
        if (err.message.includes('already fully paid') || err.message.includes('cannot process payment')) {
            return res.status(400).json({
                message: err.message,
            });
        }
        logger.error('Create payment intent error:', err);
        return res.status(500).json({
            message: 'Failed to create payment intent',
        });
    }
}
/**
 * Process a payment confirmation
 * POST /api/bookings/:id/payment
 */
export async function processPaymentController(req, res) {
    try {
        if (!req.user) {
            return res.status(401).json({ message: 'Unauthorized' });
        }
        const { id: bookingId } = req.params;
        if (!bookingId) {
            return res.status(400).json({
                message: 'Booking ID is required',
            });
        }
        const payload = processPaymentSchema.parse(req.body);
        const result = await processPayment({
            bookingId,
            paymentIntentId: payload.payment_intent_id,
            userId: req.user.id,
        }, req.user.role);
        return res.status(200).json({
            message: 'Payment processed successfully',
            payment: {
                id: result.payment.id,
                amount: result.payment.amount,
                status: result.payment.status,
                transaction_id: result.payment.transaction_id,
                paid_at: result.payment.paid_at,
            },
            booking: {
                id: result.booking.id,
                total_amount: result.booking.total_amount,
                paid_amount: result.booking.paid_amount,
                status: result.booking.status,
            },
        });
    }
    catch (err) {
        if (err.name === 'ZodError') {
            return res.status(400).json({
                message: 'Validation error',
                errors: err.errors,
            });
        }
        if (err.message === 'Booking not found' || err.message === 'PaymentIntent does not match booking') {
            return res.status(404).json({
                message: err.message,
            });
        }
        if (err.message === 'Access denied' || err.message === 'Forbidden') {
            return res.status(403).json({
                message: err.message,
            });
        }
        if (err.message.includes('already been processed') || err.message.includes('not completed')) {
            return res.status(409).json({
                message: err.message,
            });
        }
        logger.error('Process payment error:', err);
        return res.status(500).json({
            message: 'Failed to process payment',
        });
    }
}
/**
 * Create a manual payment record (for non-Stripe payments)
 * POST /api/payments
 */
export async function createPaymentRecordController(req, res) {
    try {
        if (!req.user) {
            return res.status(401).json({ message: 'Unauthorized' });
        }
        const payload = createPaymentRecordSchema.parse(req.body);
        const payment = await createPaymentRecord({
            bookingId: payload.booking_id,
            userId: req.user.id,
            amount: payload.amount,
            paymentMethod: payload.payment_method,
            transactionId: payload.transaction_id,
            paymentReference: payload.payment_reference,
            stripePaymentIntentId: payload.stripe_payment_intent_id,
            stripeChargeId: payload.stripe_charge_id,
            metadata: payload.metadata,
        }, req.user.role);
        return res.status(201).json({
            message: 'Payment record created successfully',
            payment,
        });
    }
    catch (err) {
        if (err.name === 'ZodError') {
            return res.status(400).json({
                message: 'Validation error',
                errors: err.errors,
            });
        }
        if (err.message === 'Booking not found') {
            return res.status(404).json({
                message: err.message,
            });
        }
        if (err.message === 'Forbidden' || err.message.includes('Only staff and admin')) {
            return res.status(403).json({
                message: err.message,
            });
        }
        if (err.message.includes('already exists')) {
            return res.status(409).json({
                message: err.message,
            });
        }
        logger.error('Create payment record error:', err);
        return res.status(500).json({
            message: 'Failed to create payment record',
        });
    }
}
/**
 * Get payment by ID
 * GET /api/payments/:id
 */
export async function getPaymentByIdController(req, res) {
    try {
        if (!req.user) {
            return res.status(401).json({ message: 'Unauthorized' });
        }
        const { id: paymentId } = req.params;
        if (!paymentId) {
            return res.status(400).json({
                message: 'Payment ID is required',
            });
        }
        const payment = await getPaymentById(paymentId, req.user.id, req.user.role);
        return res.status(200).json({
            payment,
        });
    }
    catch (err) {
        if (err.message === 'Payment not found') {
            return res.status(404).json({
                message: err.message,
            });
        }
        if (err.message === 'Access denied' || err.message === 'Forbidden') {
            return res.status(403).json({
                message: err.message,
            });
        }
        logger.error('Get payment by ID error:', err);
        return res.status(500).json({
            message: 'Failed to get payment',
        });
    }
}
/**
 * Get payments for a booking
 * GET /api/bookings/:id/payments
 */
export async function getPaymentsByBookingController(req, res) {
    try {
        if (!req.user) {
            return res.status(401).json({ message: 'Unauthorized' });
        }
        const { id: bookingId } = req.params;
        if (!bookingId) {
            return res.status(400).json({
                message: 'Booking ID is required',
            });
        }
        const payments = await getPaymentsByBooking(bookingId, req.user.id, req.user.role);
        return res.status(200).json({
            message: 'Payments retrieved successfully',
            payments,
        });
    }
    catch (err) {
        if (err.message === 'Booking not found') {
            return res.status(404).json({
                message: err.message,
            });
        }
        if (err.message === 'Access denied' || err.message === 'Forbidden') {
            return res.status(403).json({
                message: err.message,
            });
        }
        logger.error('Get payments by booking error:', err);
        return res.status(500).json({
            message: 'Failed to get payments',
        });
    }
}
/**
 * Process refund for a payment
 * POST /api/payments/:id/refund
 */
export async function refundPaymentController(req, res) {
    try {
        if (!req.user) {
            return res.status(401).json({ message: 'Unauthorized' });
        }
        // Only admin and staff can process refunds
        if (req.user.role !== 'admin' && req.user.role !== 'staff') {
            return res.status(403).json({
                message: 'Only staff and admin can process refunds',
            });
        }
        const { id: paymentId } = req.params;
        if (!paymentId) {
            return res.status(400).json({
                message: 'Payment ID is required',
            });
        }
        const payload = refundPaymentSchema.parse(req.body);
        // Get payment record
        const payment = await getPaymentById(paymentId, req.user.id, req.user.role);
        // Check if payment is eligible for refund
        if (payment.status !== 'completed') {
            return res.status(400).json({
                message: 'Only completed payments can be refunded',
            });
        }
        // Get charge ID from metadata
        const metadata = payment.metadata;
        const chargeId = metadata?.stripe_charge_id;
        if (!chargeId) {
            return res.status(400).json({
                message: 'Stripe charge ID not found. This payment may not be eligible for Stripe refund.',
            });
        }
        // Convert amount to cents if provided (for Stripe)
        const refundAmountCents = payload.amount ? Math.round(payload.amount * 100) : undefined;
        // Create refund via Stripe
        const refund = await createRefund(chargeId, refundAmountCents, payload.reason);
        // Calculate refund amount in dollars (for database update)
        const refundAmountDollars = payload.amount || Number(payment.amount);
        // Update payment record and booking
        // Note: In a production system, you might want to create a separate refund record
        // For now, we'll update the payment metadata and booking paid_amount
        await prisma.booking.update({
            where: { id: payment.booking_id },
            data: {
                paid_amount: {
                    decrement: refundAmountDollars,
                },
            },
        });
        await prisma.payment.update({
            where: { id: paymentId },
            data: {
                status: 'refunded',
                metadata: {
                    ...(payment.metadata || {}),
                    refund_id: refund.id,
                    refund_amount: refund.amount / 100,
                    refunded_at: new Date().toISOString(),
                },
            },
        });
        return res.status(200).json({
            message: 'Refund processed successfully',
            refund: {
                id: refund.id,
                amount: refund.amount / 100, // Convert from cents
                status: refund.status,
                reason: refund.reason,
            },
        });
    }
    catch (err) {
        if (err.name === 'ZodError') {
            return res.status(400).json({
                message: 'Validation error',
                errors: err.errors,
            });
        }
        if (err.message === 'Payment not found') {
            return res.status(404).json({
                message: err.message,
            });
        }
        if (err.message.includes('Invalid refund request') || err.message.includes('not eligible')) {
            return res.status(400).json({
                message: err.message,
            });
        }
        logger.error('Refund payment error:', err);
        return res.status(500).json({
            message: 'Failed to process refund',
        });
    }
}
/**
 * Handle Stripe webhook events
 * POST /api/webhooks/stripe
 *
 * Note: This endpoint must receive raw body, not JSON.
 * Configure Express to skip JSON parsing for this route.
 */
export async function stripeWebhookController(req, res) {
    try {
        const signature = req.headers['stripe-signature'];
        if (!signature) {
            return res.status(400).json({
                message: 'Missing Stripe signature',
            });
        }
        // Get raw body - should be Buffer if middleware configured correctly
        // For now, we'll handle both raw and parsed body
        let payload;
        if (Buffer.isBuffer(req.body)) {
            payload = req.body.toString('utf8');
        }
        else if (typeof req.body === 'string') {
            payload = req.body;
        }
        else {
            // Fallback: if body was parsed as JSON, stringify it
            // This is not ideal for webhook verification but allows testing
            payload = JSON.stringify(req.body);
            logger.warn('Webhook received parsed JSON body instead of raw body. Signature verification may fail.');
        }
        // Verify webhook signature
        const { verifyWebhookSignature } = await import('../services/stripeService.js');
        const event = verifyWebhookSignature(payload, signature);
        // Handle different event types
        switch (event.type) {
            case 'payment_intent.succeeded': {
                const paymentIntent = event.data.object;
                const bookingId = paymentIntent.metadata?.booking_id;
                if (bookingId) {
                    // Payment succeeded - this will be handled when frontend confirms
                    // But we can log it here
                    logger.info(`PaymentIntent succeeded: ${paymentIntent.id} for booking: ${bookingId}`);
                }
                break;
            }
            case 'payment_intent.payment_failed': {
                const paymentIntent = event.data.object;
                const bookingId = paymentIntent.metadata?.booking_id;
                if (bookingId) {
                    await handlePaymentFailure(bookingId, paymentIntent.id, paymentIntent.last_payment_error?.message || 'Payment failed');
                }
                break;
            }
            case 'charge.refunded': {
                const charge = event.data.object;
                logger.info(`Charge refunded: ${charge.id}`);
                // Handle refund webhook if needed
                break;
            }
            default:
                logger.info(`Unhandled webhook event type: ${event.type}`);
        }
        // Return 200 to acknowledge receipt
        return res.status(200).json({ received: true });
    }
    catch (err) {
        logger.error('Stripe webhook error:', err);
        if (err.message.includes('Invalid webhook signature')) {
            return res.status(400).json({
                message: err.message,
            });
        }
        return res.status(500).json({
            message: 'Webhook processing failed',
        });
    }
}
//# sourceMappingURL=paymentController.js.map