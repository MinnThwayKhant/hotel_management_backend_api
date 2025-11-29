import { Router } from 'express';
import express from 'express';
import { authenticate, requireRoles } from '../middleware/authMiddleware.js';
import { authLimiter } from '../middleware/rateLimit.js';
import {
	createPaymentIntentController,
	processPaymentController,
	createPaymentRecordController,
	getPaymentByIdController,
	getPaymentsByBookingController,
	refundPaymentController,
	stripeWebhookController,
} from '../controllers/paymentController.js';

const router = Router();

// Stripe webhook endpoint (public, signature verified in controller)
// This route must receive raw body for signature verification
// We use express.raw() middleware to preserve raw body
router.post(
	'/webhooks/stripe',
	express.raw({ type: 'application/json' }),
	stripeWebhookController
);

// Payment intent creation (authenticated users)
router.post(
	'/bookings/:id/create-payment-intent',
	authLimiter,
	authenticate,
	requireRoles(['admin', 'staff', 'guest']),
	createPaymentIntentController
);

// Process payment confirmation (authenticated users)
router.post(
	'/bookings/:id/payment',
	authLimiter,
	authenticate,
	requireRoles(['admin', 'staff', 'guest']),
	processPaymentController
);

// Get payments for a booking (authenticated users)
router.get(
	'/bookings/:id/payments',
	authLimiter,
	authenticate,
	requireRoles(['admin', 'staff', 'guest']),
	getPaymentsByBookingController
);

// Create manual payment record (admin/staff only)
router.post(
	'/payments',
	authLimiter,
	authenticate,
	requireRoles(['admin', 'staff']),
	createPaymentRecordController
);

// Get payment by ID (authenticated users)
router.get(
	'/payments/:id',
	authLimiter,
	authenticate,
	requireRoles(['admin', 'staff', 'guest']),
	getPaymentByIdController
);

// Process refund (admin/staff only)
router.post(
	'/payments/:id/refund',
	authLimiter,
	authenticate,
	requireRoles(['admin', 'staff']),
	refundPaymentController
);

export default router;

