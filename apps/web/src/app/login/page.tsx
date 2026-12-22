import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { Logo } from "@/components/Logo";
import { LoginForm } from "./LoginForm";

export const metadata: Metadata = { title: "Sign in", robots: { index: false } };

export default function LoginPage() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-8 px-6 py-12">
      <Logo />
      <div className="flex flex-col gap-2">
        <h1 className="font-display text-3xl font-semibold text-white">Sign in</h1>
        <p className="text-muted">To book seats and see your tickets. New here? This creates your account.</p>
      </div>
      <Suspense fallback={<div className="h-72 animate-pulse rounded-2xl bg-panel" />}>
        <LoginForm />
      </Suspense>
      <p className="text-sm text-muted">
        By continuing, you agree to our{" "}
        <Link href="/terms" className="text-accent-soft underline">
          Terms &amp; Conditions
        </Link>{" "}
        and{" "}
        <Link href="/privacy" className="text-accent-soft underline">
          Privacy Policy
        </Link>
        .
      </p>
    </main>
  );
}
