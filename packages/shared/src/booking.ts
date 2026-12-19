import { z } from "zod";
import type { BookingStatus } from "./constants";

export const createBookingSchema = z.object({
  showId: z.uuid(),
  holdId: z.uuid(),
});

/** What Razorpay Checkout hands back to the browser after a successful payment. */
export const verifyPaymentSchema = z.object({
  razorpay_order_id: z.string().min(1).max(100),
  razorpay_payment_id: z.string().min(1).max(100),
  razorpay_signature: z.string().min(1).max(200),
});

/** POST /bookings → everything the browser needs to open Razorpay Checkout. */
export interface CheckoutOrder {
  bookingId: string;
  orderId: string;
  keyId: string;
  amountPaise: number;
  currency: "INR";
  ticketAmountPaise: number;
  convenienceFeePaise: number;
  expiresAt: number;
  prefill: { name: string | null; email: string };
}

/** GET /bookings/:id */
export interface BookingDetails {
  id: string;
  status: BookingStatus;
  ticketCode: string | null;
  seatIds: string[];
  ticketAmountPaise: number;
  convenienceFeePaise: number;
  totalPaise: number;
  paymentId: string | null;
  confirmedAt: string | null;
  createdAt: string;
  show: { id: string; startsAt: string; language: string; format: string; screen: string };
  movie: { title: string; slug: string; certificate: string | null; posterUrl: string | null };
  theatre: { name: string; address: string };
  city: { name: string; slug: string };
}
