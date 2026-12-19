import type { Metadata } from "next";
import { Suspense } from "react";
import { Logo } from "@/components/Logo";
import { BookingView } from "./BookingView";

export const metadata: Metadata = { title: "Your booking", robots: { index: false } };

type Props = PageProps<"/bookings/[bookingId]">;

export default function BookingPage(props: Props) {
  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-6 px-4 py-8 sm:px-6">
      <Logo />
      <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-panel" />}>
        <BookingLoader params={props.params} />
      </Suspense>
    </main>
  );
}

async function BookingLoader({ params }: { params: Props["params"] }) {
  const { bookingId } = await params;
  return <BookingView bookingId={bookingId} />;
}
