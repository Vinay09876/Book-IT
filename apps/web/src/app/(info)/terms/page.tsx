import type { Metadata } from "next";
import Link from "next/link";
import { Fill, InfoPage, Section } from "@/components/InfoPage";
import { BUSINESS } from "@/lib/business";

export const metadata: Metadata = { title: "Terms & Conditions", description: "The terms for using Book It and booking tickets." };

export default function TermsPage() {
  return (
    <InfoPage
      title="Terms & Conditions"
      updated
      intro={
        <>
          These terms apply when you use {BUSINESS.website} (“Book It”, “we”, “us”), operated by{" "}
          <Fill value={BUSINESS.legalName} />. By creating an account or booking a ticket, you agree to them. If you don’t
          agree, please don’t use Book It.
        </>
      }
    >
      <Section title="1. What Book It does">
        <p>
          Book It is an online platform that sells cinema tickets <strong>on behalf of theatres</strong>. The theatre runs the
          show and is responsible for the screening, show timings, seating, facilities, food and safety at the venue. We are
          responsible for the booking, the payment and your ticket.
        </p>
      </Section>
      <Section title="2. Your account">
        <ul>
          <li>You sign in with Google or with a one-time code sent to your email.</li>
          <li>Keep access to your email and Google account safe: anyone who can use them can use your Book It account.</li>
          <li>
            If you are under 18, a parent or guardian must create the account and make the booking for you.
          </li>
          <li>Give correct details. We may suspend accounts used for fraud or misuse.</li>
        </ul>
      </Section>
      <Section title="3. Booking and payment">
        <ul>
          <li>
            Ticket prices are set by the theatre. A <strong>convenience fee</strong> per ticket is added for the booking
            service. The full amount, with the fee shown separately, is shown before you pay.
          </li>
          <li>
            When you pick seats, they are <strong>held for you for 8 minutes</strong> so you can pay. If you don’t finish in
            time, the seats are released.
          </li>
          <li>
            Payments are processed by Razorpay, a licensed payment aggregator. We don’t see or store your card, UPI or bank
            details.
          </li>
          <li>
            A booking is confirmed only when you see a <strong>ticket code</strong> on the booking page (we also email it).
            If your payment succeeds but the booking can’t be completed, you get an automatic full refund.
          </li>
        </ul>
      </Section>
      <Section title="4. Tickets and entry">
        <ul>
          <li>
            Show your ticket’s <strong>QR code or ticket code</strong> at the entrance. Each ticket is valid once, for the
            show, seat and date printed on it.
          </li>
          <li>
            Theatres follow the movie’s certificate from the CBFC. They may ask for ID and refuse entry to anyone below the
            allowed age (for example, “A” movies are for adults only).
          </li>
          <li>The theatre’s own rules apply at the venue (for example, outside food, bags and late entry).</li>
          <li>Tickets are for personal use. Reselling tickets, or buying them to resell, isn’t allowed.</li>
        </ul>
      </Section>
      <Section title="5. Cancellations and refunds">
        <p>
          Tickets can’t be cancelled once booked. Full refunds apply when a booking fails or a show is cancelled. Read the{" "}
          <Link href="/refund-policy">Refund &amp; Cancellation Policy</Link> for details.
        </p>
      </Section>
      <Section title="6. Changes to a show">
        <p>
          Theatres may occasionally change a show’s time or screen. If a show is cancelled, you get a full refund. If its time
          changes by more than 30 minutes and you can’t attend, contact us before the original show time and we’ll arrange a
          refund.
        </p>
      </Section>
      <Section title="7. Fair use">
        <p>You agree not to:</p>
        <ul>
          <li>use bots, scripts or automated tools to hold seats, book tickets or read the site;</li>
          <li>hold seats you don’t intend to buy, or try to block others from booking;</li>
          <li>use stolen payment methods or attempt fraud;</li>
          <li>attack, overload or try to break into Book It.</li>
        </ul>
        <p>We may cancel bookings and close accounts that break these rules.</p>
      </Section>
      <Section title="8. Content">
        <p>
          The Book It name, logo and design belong to us. Movie titles, posters and descriptions belong to their owners and are
          shown to help you choose a movie. Some descriptions come from Wikipedia under the CC BY-SA 4.0 licence and are
          credited where shown.
        </p>
      </Section>
      <Section title="9. Our liability">
        <p>
          We work hard to keep Book It accurate and available, but we can’t promise it will always be error-free or
          uninterrupted. As far as the law allows, our total liability for any booking is limited to the amount you paid for
          that booking. We aren’t responsible for what happens at the theatre, which is the theatre’s responsibility.
        </p>
      </Section>
      <Section title="10. Changes to these terms">
        <p>
          We may update these terms. The date at the top shows the latest version. Bookings made before a change follow the
          terms that applied when you booked.
        </p>
      </Section>
      <Section title="11. Governing law">
        <p>
          These terms are governed by the laws of India. Courts in <Fill value={BUSINESS.jurisdictionCity} /> have exclusive
          jurisdiction over any dispute.
        </p>
      </Section>
      <Section title="12. Contact and grievances">
        <p>
          Email <Fill value={BUSINESS.supportEmail} />, or write to our Grievance Officer,{" "}
          <Fill value={BUSINESS.grievanceOfficer} /> (<Fill value={BUSINESS.grievanceEmail} />). See{" "}
          <Link href="/contact">Contact us</Link>.
        </p>
      </Section>
    </InfoPage>
  );
}
