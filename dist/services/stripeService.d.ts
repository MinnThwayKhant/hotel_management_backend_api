import Stripe from 'stripe';
/**
 * Get or initialize Stripe client instance
 * Uses singleton pattern to ensure single instance
 */
export declare function getStripeClient(): Stripe;
/**
 * Create a Stripe PaymentIntent for a booking
 * @param bookingId - The booking ID
 * @param amount - Amount in cents (smallest currency unit)
 * @param currency - Currency code (default: usd)
 * @param metadata - Additional metadata to attach to the payment intent
 * @returns PaymentIntent with client_secret
 */
export declare function createPaymentIntent(bookingId: string, amount: number, currency?: string, metadata?: Record<string, string>): Promise<Stripe.PaymentIntent>;
/**
 * Retrieve a PaymentIntent by ID
 * @param paymentIntentId - The Stripe PaymentIntent ID
 * @returns PaymentIntent object
 */
export declare function retrievePaymentIntent(paymentIntentId: string): Promise<Stripe.PaymentIntent>;
/**
 * Confirm a PaymentIntent
 * @param paymentIntentId - The Stripe PaymentIntent ID
 * @returns Confirmed PaymentIntent
 */
export declare function confirmPaymentIntent(paymentIntentId: string): Promise<Stripe.PaymentIntent>;
/**
 * Cancel a PaymentIntent
 * @param paymentIntentId - The Stripe PaymentIntent ID
 * @returns Cancelled PaymentIntent
 */
export declare function cancelPaymentIntent(paymentIntentId: string): Promise<Stripe.PaymentIntent>;
/**
 * Create a refund for a payment
 * @param chargeId - The Stripe Charge ID
 * @param amount - Optional amount to refund in cents (if not provided, full refund)
 * @param reason - Optional reason for refund
 * @returns Refund object
 */
export declare function createRefund(chargeId: string, amount?: number, reason?: 'duplicate' | 'fraudulent' | 'requested_by_customer'): Promise<Stripe.Refund>;
/**
 * Verify webhook signature
 * @param payload - Raw request body as string
 * @param signature - Stripe signature from request headers
 * @returns Stripe Event object
 */
export declare function verifyWebhookSignature(payload: string, signature: string): Stripe.Event;
/**
 * Convert amount from dollars to cents (Stripe's smallest currency unit)
 * @param amount - Amount in dollars
 * @returns Amount in cents
 */
export declare function convertToCents(amount: number): number;
/**
 * Convert amount from cents to dollars
 * @param amount - Amount in cents
 * @returns Amount in dollars
 */
export declare function convertFromCents(amount: number): number;
//# sourceMappingURL=stripeService.d.ts.map