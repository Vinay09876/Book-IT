import type { Metadata } from "next";
import { Suspense } from "react";
import { Logo } from "@/components/Logo";
import { AppPayment } from "./AppPayment";

export const metadata: Metadata = { title: "Payment", robots: { index: false }, referrer: "no-referrer" };

type Props = PageProps<"/pay/[orderId]">;

/** Payment page for the mobile app, which opens it in the phone's browser. The website pays on the seat page instead. */
export default function PayPage(props: Props) {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-6 px-4 py-8 sm:px-6">
      <Logo />
      <Suspense fallback={<div className="h-48 animate-pulse rounded-2xl bg-panel" />}>
        <Loader params={props.params} />
      </Suspense>
    </main>
  );
}

async function Loader({ params }: { params: Props["params"] }) {
  return <AppPayment orderId={(await params).orderId} />;
}
