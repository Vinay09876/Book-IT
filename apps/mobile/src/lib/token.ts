/**
 * The login token, kept in the phone's encrypted storage (Android Keystore / iPhone Keychain).
 * The browser preview used while developing has no such storage and uses ordinary storage instead.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

const KEY = "bookit.token";
const web = Platform.OS === "web";
let token: string | null = null;

export const savedToken = () => token;

export async function loadToken() {
  token = await (web ? AsyncStorage.getItem(KEY) : SecureStore.getItemAsync(KEY)).catch(() => null);
  return token;
}

export async function saveToken(value: string | null) {
  token = value; // works for this visit even if the phone refuses to store it
  try {
    if (web) await (value ? AsyncStorage.setItem(KEY, value) : AsyncStorage.removeItem(KEY));
    else await (value ? SecureStore.setItemAsync(KEY, value) : SecureStore.deleteItemAsync(KEY));
  } catch {
    /* signed out again next time the app starts */
  }
}
