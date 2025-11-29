import Stripe from 'stripe';
import { config } from '../config/index.js';
import { InternalError, BadRequest } from '../utils/errors.js';
import logger from '../utils/logger.js';
// Initialize Stripe client
let stripeClient = null;
/**
 * Get or initialize Stripe client instance
 * Uses singleton pattern to ensure single instance
 */
export function getStripeClient() {
    if (!stripeClient) {
        if (!config.stripe.secretKey) {
            throw InternalError('Stripe secret key is not configured');
        }
        stripeClient = new Stripe(config.stripe.secretKey, {
            apiVersion: '2025-02-24.acacia',
            typescript: true,
        });
        logger.info('Stripe client initialized');
    }
    return stripeClient;
}
/**
 * Create a Stripe PaymentIntent for a booking
 * @param bookingId - The booking ID
 * @param amount - Amount in cents (smallest currency unit)
 * @param currency - Currency code (default: usd)
 * @param metadata - Additional metadata to attach to the payment intent
 * @returns PaymentIntent with client_secret
 */
export async function createPaymentIntent(bookingId, amount, currency = config.stripe.currency, metadata) {
    try {
        const stripe = getStripeClient();
        // Validate amount
        if (amount <= 0) {
            throw BadRequest('Payment amount must be greater than zero');
        }
        // Minimum amount check (Stripe requires at least $0.50 USD or equivalent)
        const minimumAmount = currency.toLowerCase() === 'usd' ? 50 : 50;
        if (amount < minimumAmount) {
            throw BadRequest(`Payment amount must be at least ${minimumAmount / 100} ${currency.toUpperCase()}`);
        }
        const paymentIntent = await stripe.paymentIntents.create({
            amount,
            currency: currency.toLowerCase(),
            metadata: {
                booking_id: bookingId,
                ...(metadata || {}),
            },
            automatic_payment_methods: {
                enabled: true,
            },
        });
        logger.info(`PaymentIntent created: ${paymentIntent.id} for booking: ${bookingId}`);
        return paymentIntent;
    }
    catch (error) {
        if (error instanceof Error && error.message.includes('BadRequest')) {
            throw error;
        }
        logger.error('Failed to create PaymentIntent:', error);
        throw InternalError('Failed to create payment intent');
    }
}
/**
 * Retrieve a PaymentIntent by ID
 * @param paymentIntentId - The Stripe PaymentIntent ID
 * @returns PaymentIntent object
 */
export async function retrievePaymentIntent(paymentIntentId) {
    try {
        const stripe = getStripeClient();
        if (!paymentIntentId || paymentIntentId.trim() === '') {
            throw BadRequest('PaymentIntent ID is required');
        }
        const paymentIntent = await stripe.paymentIntents.retrieve(paymentIntentId);
        logger.info(`PaymentIntent retrieved: ${paymentIntentId}`);
        return paymentIntent;
    }
    catch (error) {
        if (error instanceof Stripe.errors.StripeError) {
            if (error.type === 'StripeInvalidRequestError') {
                throw BadRequest('Invalid PaymentIntent ID');
            }
            logger.error('Stripe error retrieving PaymentIntent:', error);
            throw InternalError('Failed to retrieve payment intent');
        }
        logger.error('Failed to retrieve PaymentIntent:', error);
        throw InternalError('Failed to retrieve payment intent');
    }
}
/**
 * Confirm a PaymentIntent
 * @param paymentIntentId - The Stripe PaymentIntent ID
 * @returns Confirmed PaymentIntent
 */
export async function confirmPaymentIntent(paymentIntentId) {
    try {
        const stripe = getStripeClient();
        if (!paymentIntentId || paymentIntentId.trim() === '') {
            throw BadRequest('PaymentIntent ID is required');
        }
        const paymentIntent = await stripe.paymentIntents.confirm(paymentIntentId);
        logger.info(`PaymentIntent confirmed: ${paymentIntentId}`);
        return paymentIntent;
    }
    catch (error) {
        if (error instanceof Stripe.errors.StripeError) {
            if (error.type === 'StripeCardError') {
                throw BadRequest('Payment was declined. Please check your card details.');
            }
            if (error.type === 'StripeInvalidRequestError') {
                throw BadRequest('Invalid payment request');
            }
            logger.error('Stripe error confirming PaymentIntent:', error);
            throw InternalError('Failed to confirm payment');
        }
        logger.error('Failed to confirm PaymentIntent:', error);
        throw InternalError('Failed to confirm payment');
    }
}
/**
 * Cancel a PaymentIntent
 * @param paymentIntentId - The Stripe PaymentIntent ID
 * @returns Cancelled PaymentIntent
 */
export async function cancelPaymentIntent(paymentIntentId) {
    try {
        const stripe = getStripeClient();
        if (!paymentIntentId || paymentIntentId.trim() === '') {
            throw BadRequest('PaymentIntent ID is required');
        }
        const paymentIntent = await stripe.paymentIntents.cancel(paymentIntentId);
        logger.info(`PaymentIntent cancelled: ${paymentIntentId}`);
        return paymentIntent;
    }
    catch (error) {
        if (error instanceof Stripe.errors.StripeError) {
            if (error.type === 'StripeInvalidRequestError') {
                throw BadRequest('Cannot cancel this payment intent');
            }
            logger.error('Stripe error cancelling PaymentIntent:', error);
            throw InternalError('Failed to cancel payment intent');
        }
        logger.error('Failed to cancel PaymentIntent:', error);
        throw InternalError('Failed to cancel payment intent');
    }
}
/**
 * Create a refund for a payment
 * @param chargeId - The Stripe Charge ID
 * @param amount - Optional amount to refund in cents (if not provided, full refund)
 * @param reason - Optional reason for refund
 * @returns Refund object
 */
export async function createRefund(chargeId, amount, reason) {
    try {
        const stripe = getStripeClient();
        if (!chargeId || chargeId.trim() === '') {
            throw BadRequest('Charge ID is required');
        }
        const refundParams = {
            charge: chargeId,
        };
        if (amount !== undefined && amount > 0) {
            refundParams.amount = amount;
        }
        if (reason) {
            refundParams.reason = reason;
        }
        const refund = await stripe.refunds.create(refundParams);
        logger.info(`Refund created: ${refund.id} for charge: ${chargeId}`);
        return refund;
    }
    catch (error) {
        if (error instanceof Stripe.errors.StripeError) {
            if (error.type === 'StripeInvalidRequestError') {
                throw BadRequest('Invalid refund request');
            }
            logger.error('Stripe error creating refund:', error);
            throw InternalError('Failed to create refund');
        }
        logger.error('Failed to create refund:', error);
        throw InternalError('Failed to create refund');
    }
}
/**
 * Verify webhook signature
 * @param payload - Raw request body as string
 * @param signature - Stripe signature from request headers
 * @returns Stripe Event object
 */
export function verifyWebhookSignature(payload, signature) {
    try {
        const stripe = getStripeClient();
        if (!config.stripe.webhookSecret) {
            throw InternalError('Stripe webhook secret is not configured');
        }
        const event = stripe.webhooks.constructEvent(payload, signature, config.stripe.webhookSecret);
        logger.info(`Webhook verified: ${event.type} (${event.id})`);
        return event;
    }
    catch (error) {
        if (error instanceof Stripe.errors.StripeSignatureVerificationError) {
            logger.error('Webhook signature verification failed:', error);
            throw BadRequest('Invalid webhook signature');
        }
        logger.error('Webhook verification error:', error);
        throw InternalError('Failed to verify webhook signature');
    }
}
/**
 * Convert amount from dollars to cents (Stripe's smallest currency unit)
 * @param amount - Amount in dollars
 * @returns Amount in cents
 */
export function convertToCents(amount) {
    return Math.round(amount * 100);
}
/**
 * Convert amount from cents to dollars
 * @param amount - Amount in cents
 * @returns Amount in dollars
 */
export function convertFromCents(amount) {
    return amount / 100;
}
//# sourceMappingURL=stripeService.js.map