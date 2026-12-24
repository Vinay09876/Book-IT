import type { Metadata } from "next";
import Link from "next/link";
import { Fill, InfoPage, Section } from "@/components/InfoPage";
import { BUSINESS } from "@/lib/business";

export const metadata: Metadata = {
  title: "Shipping & Delivery Policy",
  description: "Book It sells e-tickets only: nothing is shipped. How and when your ticket reaches you.",
};

export default function ShippingPolicyPage() {
  return (
    <InfoPage title="Shipping & Delivery Policy" updated>
      <Section title="1. E-tickets only, nothing is shipped">
        <p>
          Book It sells <strong>electronic movie tickets (e-tickets)</strong>. We don’t ship or courier any physical product,
          so there are no shipping charges and no delivery address is needed.
        </p>
      </Section>
      <Section title="2. When and how you get your ticket">
        <p>As soon as your payment is confirmed, usually within a few seconds, your ticket is delivered:</p>
        <ul>
          <li>
            <strong>On screen</strong>, on the booking confirmation page, with its QR code and ticket code.
          </li>
          <li>
            <strong>In your account</strong>, under <Link href="/bookings">My bookings</Link>, for as long as you need it.
          </li>
          <li>
            <strong>By email</strong> to the address you signed in with, normally within a few minutes.
          </li>
        </ul>
        <p>
          At the theatre, show the QR code on your phone (or the ticket code) at the entrance. You don’t need to print it.
        </p>
      </Section>
      <Section title="3. If you don’t receive your ticket">
        <ul>
          <li>
            First check <Link href="/bookings">My bookings</Link>: the ticket is always there once the booking is confirmed,
            even if the email is late or in your spam folder.
          </li>
          <li>
            If money was taken but no booking appears, the booking didn’t complete and the amount is refunded automatically. See
            the <Link href="/refund-policy">Refund &amp; Cancellation Policy</Link>.
          </li>
          <li>
            Still stuck? Email <Fill value={BUSINESS.supportEmail} /> with your payment details and we’ll help, {BUSINESS.supportHours}.
          </li>
        </ul>
      </Section>
    </InfoPage>
  );
}
