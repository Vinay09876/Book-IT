import type { Metadata } from "next";
import Link from "next/link";
import { Fill, InfoPage, Section } from "@/components/InfoPage";
import { BUSINESS } from "@/lib/business";

export const metadata: Metadata = { title: "Contact us", description: "Get help with a booking, a refund or your account." };

export default function ContactPage() {
  return (
    <InfoPage title="Contact us" intro="Questions about a booking, a payment or your account? We’re happy to help.">
      <Section title="Customer support">
        <dl className="grid grid-cols-[7rem_1fr] gap-x-4 gap-y-3">
          <dt className="text-muted">Email</dt>
          <dd>
            <Fill value={BUSINESS.supportEmail} />
          </dd>
          <dt className="text-muted">Phone</dt>
          <dd>
            <Fill value={BUSINESS.supportPhone} />
          </dd>
          <dt className="text-muted">Hours</dt>
          <dd>{BUSINESS.supportHours}</dd>
        </dl>
        <p>
          For a booking, please include your <strong>ticket code</strong> or the email address you booked with. You’ll find
          your tickets under <Link href="/bookings">My bookings</Link>.
        </p>
      </Section>
      <Section title="Business details">
        <dl className="grid grid-cols-[7rem_1fr] gap-x-4 gap-y-3">
          <dt className="text-muted">Operated by</dt>
          <dd>
            <Fill value={BUSINESS.legalName} /> (trading as {BUSINESS.brand})
          </dd>
          <dt className="text-muted">Address</dt>
          <dd>
            <Fill value={BUSINESS.address} />
          </dd>
          <dt className="text-muted">Website</dt>
          <dd>{BUSINESS.website}</dd>
        </dl>
      </Section>
      <Section title="Grievance Officer">
        <p>
          If you have a complaint about our service or about how we handle your personal data, you can write to our Grievance
          Officer. We acknowledge complaints within 48 hours and resolve them within 15 days.
        </p>
        <dl className="grid grid-cols-[7rem_1fr] gap-x-4 gap-y-3">
          <dt className="text-muted">Name</dt>
          <dd>
            <Fill value={BUSINESS.grievanceOfficer} />
          </dd>
          <dt className="text-muted">Email</dt>
          <dd>
            <Fill value={BUSINESS.grievanceEmail} />
          </dd>
        </dl>
      </Section>
    </InfoPage>
  );
}
