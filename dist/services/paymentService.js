import { PrismaClient, PaymentMethod, PaymentStatus, BookingStatus, Role } from '../../generated/prisma/index.js';
import { BadRequest, NotFound, Conflict, Forbidden } from '../utils/errors.js';
import { createPaymentIntent, retrievePaymentIntent, confirmPaymentIntent, convertToCents, convertFromCents, } from './stripeService.js';
import logger from '../utils/logger.js';
const prisma = new PrismaClient();
/**
 * Verify user has access to booking
 * @param bookingId - The booking ID
 * @param userId - The user ID
 * @param userRole - The user role
 * @returns Booking object with related data
 */
async function verifyBookingAccess(bookingId, userId, userRole) {
    const booking = await prisma.booking.findUnique({
        where: { id: bookingId },
        include: {
            room: {
                select: {
                    id: true,
                    room_number: true,
                    type: true,
                },
            },
            guest: {
                select: {
                    id: true,
                    first_name: true,
                    last_name: true,
                    email: true,
                },
            },
        },
    });
    if (!booking) {
        throw NotFound('Booking not found');
    }
    // Role-based access control
    if (userRole === 'guest' && booking.guest_id !== userId) {
        throw Forbidden('Access denied');
    }
    return booking;
}
/**
 * Calculate payment amount for a booking
 * @param bookingId - The booking ID
 * @returns Amount in dollars that needs to be paid
 */
async function calculatePaymentAmount(bookingId) {
    const booking = await prisma.booking.findUnique({
        where: { id: bookingId },
        select: {
            total_amount: true,
            paid_amount: true,
        },
    });
    if (!booking) {
        throw NotFound('Booking not found');
    }
    const totalAmount = Number(booking.total_amount);
    const paidAmount = Number(booking.paid_amount);
    const remainingAmount = totalAmount - paidAmount;
    return Math.max(0, remainingAmount);
}
/**
 * Create a Stripe PaymentIntent for a booking
 * @param data - Payment intent creation data
 * @param userId - The user ID
 * @param userRole - The user role
 * @returns PaymentIntent with client_secret
 */
export async function createBookingPaymentIntent(data, userId, userRole) {
    // Verify booking access
    const booking = await verifyBookingAccess(data.bookingId, userId, userRole);
    // Check booking status - only allow payment for pending or confirmed bookings
    if (booking.status === 'checked_out' || booking.status === 'cancelled') {
        throw BadRequest('Cannot process payment for cancelled or checked-out bookings');
    }
    // Calculate payment amount
    let paymentAmount = data.amount;
    if (paymentAmount === undefined) {
        paymentAmount = await calculatePaymentAmount(data.bookingId);
    }
    if (paymentAmount <= 0) {
        throw BadRequest('Booking is already fully paid');
    }
    // Convert to cents for Stripe
    const amountInCents = convertToCents(paymentAmount);
    // Create PaymentIntent
    const paymentIntent = await createPaymentIntent(data.bookingId, amountInCents, data.currency || 'usd', {
        booking_id: data.bookingId,
        user_id: userId,
        room_number: booking.room.room_number,
    });
    logger.info(`PaymentIntent created for booking ${data.bookingId}: ${paymentIntent.id}`);
    return {
        paymentIntentId: paymentIntent.id,
        clientSecret: paymentIntent.client_secret || '',
        amount: paymentAmount,
    };
}
/**
 * Process a successful payment and create payment record
 * @param data - Payment processing data
 * @param userRole - The user role
 * @returns Payment record and updated booking
 */
export async function processPayment(data, userRole) {
    // Verify booking access
    const booking = await verifyBookingAccess(data.bookingId, data.userId, userRole);
    // Retrieve and verify PaymentIntent
    const paymentIntent = await retrievePaymentIntent(data.paymentIntentId);
    // Verify PaymentIntent belongs to this booking
    if (paymentIntent.metadata?.booking_id !== data.bookingId) {
        throw BadRequest('PaymentIntent does not match booking');
    }
    // Check payment status
    if (paymentIntent.status !== 'succeeded') {
        throw BadRequest(`Payment is not completed. Current status: ${paymentIntent.status}`);
    }
    // Check if payment already processed
    const existingPayment = await prisma.payment.findFirst({
        where: {
            transaction_id: paymentIntent.id,
        },
    });
    if (existingPayment) {
        throw Conflict('Payment has already been processed');
    }
    // Get charge ID from latest charge
    const chargeId = paymentIntent.latest_charge;
    if (!chargeId || typeof chargeId !== 'string') {
        throw BadRequest('Payment charge not found');
    }
    // Calculate amount from PaymentIntent (convert from cents)
    const amount = convertFromCents(paymentIntent.amount);
    // Create payment record
    const payment = await prisma.payment.create({
        data: {
            booking_id: data.bookingId,
            user_id: data.userId,
            amount,
            payment_method: 'online',
            status: 'completed',
            transaction_id: paymentIntent.id,
            payment_reference: chargeId,
            metadata: {
                stripe_payment_intent_id: paymentIntent.id,
                stripe_charge_id: chargeId,
                currency: paymentIntent.currency,
                amount_received: paymentIntent.amount_received,
            },
        },
        include: {
            booking: {
                select: {
                    id: true,
                    total_amount: true,
                    paid_amount: true,
                    status: true,
                },
            },
        },
    });
    // Update booking paid_amount
    const updatedBooking = await prisma.booking.update({
        where: { id: data.bookingId },
        data: {
            paid_amount: {
                increment: amount,
            },
        },
        include: {
            room: {
                select: {
                    id: true,
                    room_number: true,
                    type: true,
                },
            },
            guest: {
                select: {
                    id: true,
                    first_name: true,
                    last_name: true,
                    email: true,
                },
            },
        },
    });
    // Update booking status to confirmed if fully paid
    const totalAmount = Number(updatedBooking.total_amount);
    const paidAmount = Number(updatedBooking.paid_amount);
    if (paidAmount >= totalAmount && updatedBooking.status === 'pending') {
        await prisma.booking.update({
            where: { id: data.bookingId },
            data: {
                status: 'confirmed',
            },
        });
        updatedBooking.status = 'confirmed';
    }
    logger.info(`Payment processed for booking ${data.bookingId}: Payment ${payment.id}`);
    return {
        payment,
        booking: updatedBooking,
    };
}
/**
 * Create a payment record manually (for non-Stripe payments)
 * @param data - Payment record data
 * @param userRole - The user role (must be admin or staff)
 * @returns Payment record
 */
export async function createPaymentRecord(data, userRole) {
    // Only admin and staff can create manual payment records
    if (userRole !== 'admin' && userRole !== 'staff') {
        throw Forbidden('Only staff and admin can create manual payment records');
    }
    // Verify booking exists
    const booking = await prisma.booking.findUnique({
        where: { id: data.bookingId },
        select: {
            id: true,
            total_amount: true,
            paid_amount: true,
            status: true,
        },
    });
    if (!booking) {
        throw NotFound('Booking not found');
    }
    // Validate amount
    if (data.amount <= 0) {
        throw BadRequest('Payment amount must be greater than zero');
    }
    // Check if transaction_id already exists
    const existingPayment = await prisma.payment.findUnique({
        where: {
            transaction_id: data.transactionId,
        },
    });
    if (existingPayment) {
        throw Conflict('Payment with this transaction ID already exists');
    }
    // Create payment record
    const payment = await prisma.payment.create({
        data: {
            booking_id: data.bookingId,
            user_id: data.userId,
            amount: data.amount,
            payment_method: data.paymentMethod,
            status: 'completed',
            transaction_id: data.transactionId,
            payment_reference: data.paymentReference,
            metadata: {
                ...(data.metadata || {}),
                ...(data.stripePaymentIntentId && { stripe_payment_intent_id: data.stripePaymentIntentId }),
                ...(data.stripeChargeId && { stripe_charge_id: data.stripeChargeId }),
            },
        },
        include: {
            booking: {
                select: {
                    id: true,
                    total_amount: true,
                    paid_amount: true,
                    status: true,
                },
            },
        },
    });
    // Update booking paid_amount
    const updatedBooking = await prisma.booking.update({
        where: { id: data.bookingId },
        data: {
            paid_amount: {
                increment: data.amount,
            },
        },
    });
    // Update booking status to confirmed if fully paid
    const totalAmount = Number(updatedBooking.total_amount);
    const paidAmount = Number(updatedBooking.paid_amount);
    if (paidAmount >= totalAmount && updatedBooking.status === 'pending') {
        await prisma.booking.update({
            where: { id: data.bookingId },
            data: {
                status: 'confirmed',
            },
        });
    }
    logger.info(`Manual payment record created for booking ${data.bookingId}: Payment ${payment.id}`);
    return payment;
}
/**
 * Get payment by ID
 * @param paymentId - The payment ID
 * @param userId - The user ID
 * @param userRole - The user role
 * @returns Payment record
 */
export async function getPaymentById(paymentId, userId, userRole) {
    const payment = await prisma.payment.findUnique({
        where: { id: paymentId },
        include: {
            booking: {
                include: {
                    room: {
                        select: {
                            id: true,
                            room_number: true,
                            type: true,
                        },
                    },
                    guest: {
                        select: {
                            id: true,
                            first_name: true,
                            last_name: true,
                            email: true,
                        },
                    },
                },
            },
            user: {
                select: {
                    id: true,
                    first_name: true,
                    last_name: true,
                    email: true,
                },
            },
        },
    });
    if (!payment) {
        throw NotFound('Payment not found');
    }
    // Role-based access control
    if (userRole === 'guest' && payment.booking.guest_id !== userId) {
        throw Forbidden('Access denied');
    }
    return payment;
}
/**
 * Get payments for a booking
 * @param bookingId - The booking ID
 * @param userId - The user ID
 * @param userRole - The user role
 * @returns Array of payment records
 */
export async function getPaymentsByBooking(bookingId, userId, userRole) {
    // Verify booking access
    await verifyBookingAccess(bookingId, userId, userRole);
    const payments = await prisma.payment.findMany({
        where: {
            booking_id: bookingId,
        },
        include: {
            user: {
                select: {
                    id: true,
                    first_name: true,
                    last_name: true,
                    email: true,
                },
            },
        },
        orderBy: {
            created_at: 'desc',
        },
    });
    return payments;
}
/**
 * Handle payment failure
 * @param bookingId - The booking ID
 * @param paymentIntentId - The PaymentIntent ID
 * @param error - Error message
 */
export async function handlePaymentFailure(bookingId, paymentIntentId, error) {
    try {
        // Check if payment record already exists
        const existingPayment = await prisma.payment.findFirst({
            where: {
                transaction_id: paymentIntentId,
            },
        });
        if (existingPayment) {
            // Update existing payment to failed
            await prisma.payment.update({
                where: { id: existingPayment.id },
                data: {
                    status: 'failed',
                    metadata: {
                        ...(existingPayment.metadata || {}),
                        failure_reason: error,
                        failed_at: new Date().toISOString(),
                    },
                },
            });
        }
        else {
            // Create failed payment record for tracking
            await prisma.payment.create({
                data: {
                    booking_id: bookingId,
                    amount: 0, // No amount for failed payments
                    payment_method: 'online',
                    status: 'failed',
                    transaction_id: paymentIntentId,
                    metadata: {
                        failure_reason: error,
                        failed_at: new Date().toISOString(),
                    },
                },
            });
        }
        logger.warn(`Payment failure recorded for booking ${bookingId}: ${error}`);
    }
    catch (error) {
        logger.error('Failed to record payment failure:', error);
        // Don't throw - this is a logging operation
    }
}
//# sourceMappingURL=paymentService.js.map