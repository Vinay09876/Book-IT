import type { Metadata } from "next";
import Link from "next/link";
import { Fill, InfoPage, Section } from "@/components/InfoPage";
import { BUSINESS } from "@/lib/business";

export const metadata: Metadata = {
  title: "Refund & Cancellation Policy",
  description: "Tickets can't be cancelled once booked. When you get an automatic refund, and how long it takes.",
};

export default function RefundPolicyPage() {
  return (
    <InfoPage title="Refund & Cancellation Policy" updated>
      <Section title="1. Tickets can’t be cancelled">
        <p>
          Once a booking is confirmed, it <strong>can’t be cancelled, changed or transferred</strong> to another show, and
          the amount paid isn’t refundable, except in the cases listed below. Please check the movie, date, time, theatre and
          seats before you pay.
        </p>
      </Section>
      <Section title="2. When you get a full refund">
        <p>You get a full refund of the amount you paid, including the convenience fee, when:</p>
        <ul>
          <li>
            <strong>The booking fails after you pay.</strong> For example, your seats were taken before your payment finished,
            or the payment was confirmed after your seat hold ended. The refund starts automatically and we email you.
          </li>
          <li>
            <strong>The theatre cancels the show</strong>, or it can’t be screened (for example, a technical failure or an
            order from the authorities).
          </li>
          <li>
            <strong>You were charged more than once</strong> for the same booking. The extra payment is refunded.
          </li>
        </ul>
      </Section>
      <Section title="3. No refund in these cases">
        <ul>
          <li>You arrive late or miss the show.</li>
          <li>
            The theatre refuses entry because the movie’s certificate doesn’t allow your age (for example, “A” movies are for
            adults only), or because you don’t follow the theatre’s rules.
          </li>
          <li>You change your mind after the booking is confirmed.</li>
        </ul>
      </Section>
      <Section title="4. How and when refunds reach you">
        <p>
          Refunds go back to the <strong>same payment method</strong> you used (UPI, card, net banking or wallet). They are
          usually credited within <strong>5 to 7 working days</strong> after we start the refund. Exact timing depends on your
          bank. The status of your booking shows under <Link href="/bookings">My bookings</Link>.
        </p>
      </Section>
      <Section title="5. Need help?">
        <p>
          If a refund hasn’t reached you within 7 working days, email us at <Fill value={BUSINESS.supportEmail} /> with your
          booking details. See <Link href="/contact">Contact us</Link> for other ways to reach us.
        </p>
      </Section>
    </InfoPage>
  );
}
