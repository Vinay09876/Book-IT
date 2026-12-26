import * as Crypto from "expo-crypto";
import { Platform } from "react-native";
import * as WebBrowser from "expo-web-browser";
import { API_URL, send } from "@/lib/api";

const web = Platform.OS === "web"; // the browser preview used while developing
/** Must match APP_RETURN / DEV_APP_RETURN in apps/api/src/routes/auth.ts. */
const RETURN = web ? "http://localhost:8081/login" : "bookit://google";

/**
 * Google sign-in on Google's own page in the phone's browser (Google doesn't allow it inside apps).
 * The app keeps a random secret and sends only its hash; the code that comes back works only with
 * that secret, so another app that catches the return link can't sign in with it.
 */
export async function googleSignIn(): Promise<{ token?: string; error?: string }> {
  const verifier = [...Crypto.getRandomBytes(32)].map((b) => b.toString(16).padStart(2, "0")).join("");
  const hash = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, verifier, { encoding: Crypto.CryptoEncoding.BASE64 });
  const challenge = hash.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

  const result = await WebBrowser.openAuthSessionAsync(`${API_URL}/auth/google?app=${challenge}${web ? "&web=1" : ""}`, RETURN);
  if (result.type !== "success") return {}; // closed by the customer
  const answer = new URL(result.url).searchParams;
  const code = answer.get("code");
  if (!code) return { error: answer.get("error") ?? "google_failed" };
  const { data } = await send<{ token?: string; error?: string }>("POST", "/auth/google/app", { code, verifier });
  return data.token ? { token: data.token } : { error: "google_failed" };
}
