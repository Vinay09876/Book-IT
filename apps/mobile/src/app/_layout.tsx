import { useEffect } from "react";
import { SpaceGrotesk_700Bold, useFonts } from "@expo-google-fonts/space-grotesk";
import { DarkTheme, Stack, ThemeProvider } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { CityProvider } from "@/lib/city";
import { c, display } from "@/lib/theme";

void SplashScreen.preventAutoHideAsync();

const theme = { ...DarkTheme, colors: { ...DarkTheme.colors, background: c.ink, card: c.panel, text: c.white, border: c.line, primary: c.accent } };

export default function RootLayout() {
  const [loaded, error] = useFonts({ SpaceGrotesk_700Bold });
  const ready = loaded || !!error; // a missing font is no reason to keep people out
  useEffect(() => {
    if (ready) SplashScreen.hide();
  }, [ready]);
  if (!ready) return null;

  return (
    <ThemeProvider value={theme}>
      <CityProvider>
        <StatusBar style="light" />
        <Stack screenOptions={{ headerTitleStyle: { fontFamily: display }, headerTintColor: c.white, headerShadowVisible: false }}>
          <Stack.Screen name="index" options={{ headerShown: false }} />
          <Stack.Screen name="city" options={{ title: "Choose your city" }} />
          <Stack.Screen name="movie/[slug]" options={{ title: "" }} />
        </Stack>
      </CityProvider>
    </ThemeProvider>
  );
}
