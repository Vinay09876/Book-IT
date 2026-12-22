"use client";

import { useRouter } from "next/navigation";
import type { PartnerTheatre } from "@bookit/shared";
import { RequireSignIn } from "@/components/RequireSignIn";
import { TheatreForm } from "@/components/TheatreForm";
import { api } from "@/lib/partner-api";
import { refreshSession } from "@/lib/session";

export function ApplyForm() {
  const router = useRouter();
  return (
    <RequireSignIn title="Sign in to register your theatre">
      {() => (
        <TheatreForm
          submitLabel="Submit for approval"
          onSubmit={async (values) => {
            const t = await api<PartnerTheatre>("/partner/theatres", { method: "POST", body: values });
            await refreshSession(); // you're a partner now
            router.push(`/partner/theatre?id=${t.id}`);
          }}
        />
      )}
    </RequireSignIn>
  );
}
