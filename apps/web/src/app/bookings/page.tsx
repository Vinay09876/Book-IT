import type { Metadata } from "next";
import { Logo } from "@/components/Logo";
import { MyBookings } from "./MyBookings";

export const metadata: Metadata = { title: "My bookings", robots: { index: false } };

export default function MyBookingsPage() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-4 py-8 sm:px-6">
      <Logo />
      <h1 className="font-display text-3xl font-semibold text-white">My bookings</h1>
      <MyBookings />
    </main>
  );
}
