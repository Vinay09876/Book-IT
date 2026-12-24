import type { Metadata } from "next";
import Link from "next/link";
import { InfoPage, Section } from "@/components/InfoPage";

export const metadata: Metadata = {
  title: "About us",
  description: "Book It is an online movie ticket booking platform: pick your seats and get your ticket in minutes.",
};

export default function AboutPage() {
  return (
    <InfoPage
      title="About Book It"
      intro="Book It is an online movie ticket booking platform. Find what’s playing at theatres near you, pick your exact seats, pay securely, and get your ticket in seconds."
    >
      <Section title="What we do">
        <p>
          We work with cinema theatres to sell their tickets online. You choose a movie, a show and your seats on Book It; the
          theatre runs the show. Each ticket comes with a QR code that you show at the theatre entrance.
        </p>
      </Section>
      <Section title="Why Book It">
        <ul>
          <li>
            <strong>Live seat maps.</strong> Seats update in real time, so the seat you pick is really free.
          </li>
          <li>
            <strong>Your seats are held while you pay.</strong> Nobody else can take them during checkout.
          </li>
          <li>
            <strong>Secure payments</strong> through Razorpay, with UPI, cards, net banking and wallets.
          </li>
          <li>
            <strong>Automatic refunds.</strong> If a booking can’t be completed after you pay, the money goes back
            automatically.
          </li>
          <li>
            <strong>Movies in your language</strong>, with Telugu, Hindi, Tamil and more, and theatres in more cities coming
            soon.
          </li>
        </ul>
      </Section>
      <Section title="For theatres">
        <p>
          Run a cinema? List it on Book It for free and keep 100% of the ticket price. <Link href="/for-theatres">See how it works</Link>.
        </p>
      </Section>
    </InfoPage>
  );
}
