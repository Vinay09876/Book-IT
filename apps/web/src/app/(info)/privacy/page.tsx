import type { Metadata } from "next";
import Link from "next/link";
import { Fill, InfoPage, Section } from "@/components/InfoPage";
import { BUSINESS } from "@/lib/business";

export const metadata: Metadata = { title: "Privacy Policy", description: "What personal data Book It collects, why, and your rights." };

export default function PrivacyPage() {
  return (
    <InfoPage
      title="Privacy Policy"
      updated
      intro={
        <>
          This policy explains what personal data {BUSINESS.brand} (operated by <Fill value={BUSINESS.legalName} />)
          collects, why, and the choices you have. It follows India’s Digital Personal Data Protection Act, 2023 and the IT
          Rules. We collect only what we need to sell you tickets, and <strong>we never sell your data</strong>.
        </>
      }
    >
      <Section title="1. What we collect">
        <ul>
          <li>
            <strong>Account details:</strong> your email address. If you sign in with Google, also your name and profile
            photo from your Google account.
          </li>
          <li>
            <strong>Bookings:</strong> the shows, seats, amounts and ticket codes of your bookings, and whether you used the
            ticket.
          </li>
          <li>
            <strong>Payment status:</strong> the payment and order reference numbers from Razorpay, and whether a payment
            succeeded or was refunded. Your card, UPI and bank details go straight to Razorpay. We never see or store them.
          </li>
          <li>
            <strong>Security data:</strong> one-way scrambled (hashed) sign-in codes and a hashed form of your IP address,
            kept briefly to stop abuse such as code spamming.
          </li>
        </ul>
      </Section>
      <Section title="2. Your location">
        <p>
          When you tap <strong>“Detect my location”</strong>, your browser asks for permission. Your location is used{" "}
          <strong>only in your browser</strong> to pick the nearest city. It is never sent to or stored on our servers.
        </p>
      </Section>
      <Section title="3. Why we use it">
        <ul>
          <li>to create your account and sign you in;</li>
          <li>to sell you tickets, send your ticket by email, and process refunds;</li>
          <li>to help you when you contact support;</li>
          <li>to prevent fraud and keep the service secure;</li>
          <li>to keep the records that tax and accounting laws require.</li>
        </ul>
        <p>We don’t send marketing emails unless you choose to receive them, and we don’t use ad trackers.</p>
      </Section>
      <Section title="4. Who we share it with">
        <p>Only with services that help us run Book It, and only what each one needs:</p>
        <ul>
          <li>
            <strong>Theatres:</strong> the booking details needed to admit you (ticket code, show, seats).
          </li>
          <li>
            <strong>Razorpay</strong> (payments), <strong>Resend</strong> (emails), <strong>Google</strong> (if you sign in
            with Google), <strong>Cloudflare</strong> (hosting and security) and <strong>Neon</strong> (database).
          </li>
          <li>Government authorities, when the law requires it.</li>
        </ul>
        <p>
          Some of these providers store data outside India (for example, our database is in Singapore). They are required to
          protect it.
        </p>
      </Section>
      <Section title="5. Cookies and local storage">
        <ul>
          <li>
            <strong>A sign-in cookie</strong> keeps you signed in for up to 30 days. A short-lived cookie protects Google
            sign-in.
          </li>
          <li>
            Your browser remembers your <strong>chosen city</strong> and, during checkout, the seats you picked. These stay on
            your device.
          </li>
        </ul>
        <p>We don’t use advertising or cross-site tracking cookies.</p>
      </Section>
      <Section title="6. How long we keep it">
        <p>
          Account details: while your account is open. Bookings and payment records: as long as tax and accounting laws
          require. Sign-in codes expire after 10 minutes, and security data is deleted soon after.
        </p>
      </Section>
      <Section title="7. Your rights">
        <p>You can ask us to:</p>
        <ul>
          <li>tell you what personal data we hold about you;</li>
          <li>correct or update it;</li>
          <li>delete your account and data (except records the law requires us to keep);</li>
          <li>withdraw consent you’ve given.</li>
        </ul>
        <p>
          Email <Fill value={BUSINESS.grievanceEmail} />. We reply within 15 days. If you’re not satisfied, you can complain to
          the Data Protection Board of India.
        </p>
      </Section>
      <Section title="8. Security">
        <p>
          Everything is sent over encrypted connections (HTTPS). Sign-in codes are stored only in hashed form, and access to
          data is limited to what’s needed to run the service.
        </p>
      </Section>
      <Section title="9. Children">
        <p>
          If you are under 18, a parent or guardian must create the account and make the booking for you.
        </p>
      </Section>
      <Section title="10. Changes and contact">
        <p>
          We’ll update this page if anything changes, and the date at the top shows the latest version. Questions? Write to our
          Grievance Officer, <Fill value={BUSINESS.grievanceOfficer} /> (<Fill value={BUSINESS.grievanceEmail} />), or see{" "}
          <Link href="/contact">Contact us</Link>.
        </p>
      </Section>
    </InfoPage>
  );
}
