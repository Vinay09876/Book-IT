import { useEffect, useState } from "react";
import { Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { Button, TextButton } from "@/components/ui";
import { send } from "@/lib/api";
import { googleSignIn } from "@/lib/google";
import { useSession } from "@/lib/session";
import { c, display } from "@/lib/theme";

// Browser preview only: this page, reopened in Google's popup, hands the result back and closes.
WebBrowser.maybeCompleteAuthSession();

const ERRORS: Record<string, string> = {
  google_unavailable: "Google sign-in isn’t available right now. Use your email instead.",
  google_failed: "Google sign-in didn’t work. Please try again, or use your email.",
  invalid_email: "Enter a valid email address.",
  too_many_requests: "Too many codes requested. Please wait an hour and try again.",
  email_failed: "We couldn’t send the email. Please try again in a minute.",
  email_unavailable: "Email sign-in is temporarily unavailable. Please try again later.",
  invalid_code: "Enter the 6-digit code from the email.",
  code_expired: "This code has expired. Ask for a new one.",
  too_many_attempts: "Too many wrong tries. Ask for a new code.",
};
const NETWORK = "Network problem. Check your connection and try again.";
const RESEND_AFTER_S = 30;

export default function Login() {
  const { signIn, signedIn } = useSession();
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [devCode, setDevCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [atGoogle, setAtGoogle] = useState(false);
  const [wait, setWait] = useState(0);

  // Signed in: back to where the customer was, e.g. the seats they picked.
  useEffect(() => {
    if (!signedIn) return;
    if (router.canGoBack()) router.back();
    else router.replace("/");
  }, [signedIn]);

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  async function sendCode() {
    if (busy || !email.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const { ok, data } = await send<{ error?: string; devCode?: string }>("POST", "/auth/email/start", { email });
      if (!ok) return setError(ERRORS[data.error ?? ""] ?? "Something went wrong. Please try again.");
      setDevCode(data.devCode ?? null);
      setCode("");
      setStep("code");
      setWait(RESEND_AFTER_S);
    } catch {
      setError(NETWORK);
    } finally {
      setBusy(false);
    }
  }

  async function google() {
    if (busy) return;
    setBusy(true);
    setAtGoogle(true);
    setError(null);
    try {
      const r = await googleSignIn();
      if (r.token) await signIn(r.token);
      else if (r.error && r.error !== "google_cancelled") setError(ERRORS[r.error] ?? ERRORS.google_failed!);
    } catch {
      setError(NETWORK);
    } finally {
      setBusy(false);
      setAtGoogle(false);
    }
  }

  async function verify() {
    if (busy || code.length !== 6) return;
    setBusy(true);
    setError(null);
    try {
      const { ok, data } = await send<{ token?: string; error?: string; attemptsLeft?: number }>("POST", "/auth/email/verify", { email, code, app: true });
      if (ok && data.token) return await signIn(data.token);
      if (data.error === "wrong_code") setError(`That code isn’t right. ${data.attemptsLeft ? `${data.attemptsLeft} tries left.` : "Ask for a new code."}`);
      else setError(ERRORS[data.error ?? ""] ?? "Something went wrong. Please try again.");
    } catch {
      setError(NETWORK);
    } finally {
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView style={s.screen} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
        <Text style={s.h1} accessibilityRole="header">
          {step === "email" ? "Sign in to Book It" : "Check your email"}
        </Text>
        {error && (
          <Text style={s.error} accessibilityRole="alert">
            {error}
          </Text>
        )}

        {step === "email" ? (
          <>
            <Pressable style={({ pressed }) => [s.google, (pressed || busy) && { opacity: 0.7 }]} onPress={() => void google()} disabled={busy} accessibilityRole="button">
              <Image source={require("../../assets/google.png")} style={{ width: 20, height: 20 }} />
              <Text style={s.googleText}>{atGoogle ? "Waiting for Google…" : "Continue with Google"}</Text>
            </Pressable>
            <View style={s.or}>
              <View style={s.rule} />
              <Text style={s.orText}>OR</Text>
              <View style={s.rule} />
            </View>
            <Text style={s.text}>We’ll email you a 6-digit code. No password needed. Use the same email as on the website to see your bookings here.</Text>
            <TextInput
              value={email}
              onChangeText={setEmail}
              onSubmitEditing={() => void sendCode()}
              placeholder="you@example.com"
              placeholderTextColor={c.muted}
              accessibilityLabel="Email address"
              inputMode="email"
              autoCapitalize="none"
              autoComplete="email"
              autoCorrect={false}
              returnKeyType="send"
              style={s.field}
            />
            <Button label={busy && !atGoogle ? "Sending…" : "Email me a code"} onPress={() => void sendCode()} disabled={busy || !email.trim()} />
          </>
        ) : (
          <>
            <Text style={s.text}>
              We sent a 6-digit code to <Text style={s.strong}>{email.trim()}</Text>.
            </Text>
            {devCode && (
              <Text style={s.dev}>
                Test mode: your code is <Text style={s.strong}>{devCode}</Text>
              </Text>
            )}
            <TextInput
              value={code}
              onChangeText={(v) => setCode(v.replace(/\D/g, "").slice(0, 6))}
              onSubmitEditing={() => void verify()}
              placeholder="••••••"
              placeholderTextColor={c.muted}
              accessibilityLabel="6-digit code"
              inputMode="numeric"
              autoComplete="one-time-code"
              textContentType="oneTimeCode"
              autoFocus
              style={[s.field, s.code]}
            />
            <Button label={busy ? "Checking…" : "Sign in"} onPress={() => void verify()} disabled={busy || code.length !== 6} />
            <View style={s.row}>
              <TextButton
                label="Change email"
                onPress={() => {
                  setStep("email");
                  setError(null);
                }}
              />
              <TextButton label={wait > 0 ? `Resend code in ${wait}s` : "Resend code"} onPress={() => void sendCode()} disabled={wait > 0 || busy} />
            </View>
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: c.ink },
  body: { padding: 20, gap: 16 },
  h1: { fontFamily: display, color: c.white, fontSize: 26 },
  text: { color: c.fg2, fontSize: 15, lineHeight: 22 },
  strong: { color: c.white, fontWeight: "700" },
  error: { color: c.warn, fontSize: 14, lineHeight: 20, borderWidth: 1, borderColor: "rgba(242,184,96,0.4)", backgroundColor: "rgba(242,184,96,0.1)", borderRadius: 10, padding: 12 },
  dev: { color: c.fg, fontSize: 14, borderWidth: 1, borderColor: "rgba(91,140,255,0.4)", backgroundColor: "rgba(91,140,255,0.1)", borderRadius: 10, padding: 12 },
  field: { minHeight: 52, borderRadius: 12, borderWidth: 1, borderColor: c.edge, backgroundColor: c.field, color: c.white, paddingHorizontal: 16, fontSize: 16 },
  code: { textAlign: "center", fontSize: 26, letterSpacing: 10 },
  google: { minHeight: 50, flexDirection: "row", gap: 12, alignItems: "center", justifyContent: "center", borderRadius: 12, backgroundColor: c.white },
  googleText: { color: "#1f1f1f", fontSize: 16, fontWeight: "700" },
  or: { flexDirection: "row", alignItems: "center", gap: 12 },
  rule: { flex: 1, height: 1, backgroundColor: c.line },
  orText: { color: c.muted, fontSize: 12, letterSpacing: 1 },
  row: { flexDirection: "row", justifyContent: "space-between" },
});
