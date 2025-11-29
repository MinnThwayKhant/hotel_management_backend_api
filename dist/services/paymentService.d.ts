import { PaymentMethod, Role } from '../../generated/prisma/index.js';
export interface CreatePaymentIntentData {
    bookingId: string;
    amount?: number;
    currency?: string;
}
export interface ProcessPaymentData {
    bookingId: string;
    paymentIntentId: string;
    userId: string;
}
export interface CreatePaymentRecordData {
    bookingId: string;
    userId: string;
    amount: number;
    paymentMethod: PaymentMethod;
    transactionId: string;
    paymentReference?: string;
    stripePaymentIntentId?: string;
    stripeChargeId?: string;
    metadata?: Record<string, any>;
}
export interface RefundPaymentData {
    paymentId: string;
    amount?: number;
    reason?: 'duplicate' | 'fraudulent' | 'requested_by_customer';
}
/**
 * Create a Stripe PaymentIntent for a booking
 * @param data - Payment intent creation data
 * @param userId - The user ID
 * @param userRole - The user role
 * @returns PaymentIntent with client_secret
 */
export declare function createBookingPaymentIntent(data: CreatePaymentIntentData, userId: string, userRole: Role): Promise<{
    paymentIntentId: string;
    clientSecret: string;
    amount: number;
}>;
/**
 * Process a successful payment and create payment record
 * @param data - Payment processing data
 * @param userRole - The user role
 * @returns Payment record and updated booking
 */
export declare function processPayment(data: ProcessPaymentData, userRole: Role): Promise<{
    payment: any;
    booking: any;
}>;
/**
 * Create a payment record manually (for non-Stripe payments)
 * @param data - Payment record data
 * @param userRole - The user role (must be admin or staff)
 * @returns Payment record
 */
export declare function createPaymentRecord(data: CreatePaymentRecordData, userRole: Role): Promise<any>;
/**
 * Get payment by ID
 * @param paymentId - The payment ID
 * @param userId - The user ID
 * @param userRole - The user role
 * @returns Payment record
 */
export declare function getPaymentById(paymentId: string, userId: string, userRole: Role): Promise<any>;
/**
 * Get payments for a booking
 * @param bookingId - The booking ID
 * @param userId - The user ID
 * @param userRole - The user role
 * @returns Array of payment records
 */
export declare function getPaymentsByBooking(bookingId: string, userId: string, userRole: Role): Promise<any[]>;
/**
 * Handle payment failure
 * @param bookingId - The booking ID
 * @param paymentIntentId - The PaymentIntent ID
 * @param error - Error message
 */
export declare function handlePaymentFailure(bookingId: string, paymentIntentId: string, error: string): Promise<void>;
//# sourceMappingURL=paymentService.d.ts.map