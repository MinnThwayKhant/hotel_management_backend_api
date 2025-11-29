import type { Request, Response } from 'express';
import type { AuthenticatedRequest } from '../middleware/authMiddleware.js';
/**
 * Create a Stripe PaymentIntent for a booking
 * POST /api/bookings/:id/create-payment-intent
 */
export declare function createPaymentIntentController(req: AuthenticatedRequest, res: Response): Promise<Response<any, Record<string, any>>>;
/**
 * Process a payment confirmation
 * POST /api/bookings/:id/payment
 */
export declare function processPaymentController(req: AuthenticatedRequest, res: Response): Promise<Response<any, Record<string, any>>>;
/**
 * Create a manual payment record (for non-Stripe payments)
 * POST /api/payments
 */
export declare function createPaymentRecordController(req: AuthenticatedRequest, res: Response): Promise<Response<any, Record<string, any>>>;
/**
 * Get payment by ID
 * GET /api/payments/:id
 */
export declare function getPaymentByIdController(req: AuthenticatedRequest, res: Response): Promise<Response<any, Record<string, any>>>;
/**
 * Get payments for a booking
 * GET /api/bookings/:id/payments
 */
export declare function getPaymentsByBookingController(req: AuthenticatedRequest, res: Response): Promise<Response<any, Record<string, any>>>;
/**
 * Process refund for a payment
 * POST /api/payments/:id/refund
 */
export declare function refundPaymentController(req: AuthenticatedRequest, res: Response): Promise<Response<any, Record<string, any>>>;
/**
 * Handle Stripe webhook events
 * POST /api/webhooks/stripe
 *
 * Note: This endpoint must receive raw body, not JSON.
 * Configure Express to skip JSON parsing for this route.
 */
export declare function stripeWebhookController(req: Request, res: Response): Promise<Response<any, Record<string, any>>>;
//# sourceMappingURL=paymentController.d.ts.map