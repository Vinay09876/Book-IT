import { useState } from "react";
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { Image } from "expo-image";
import { posterPalette } from "@bookit/shared";
import { API_URL } from "@/lib/api";
import { c, display } from "@/lib/theme";

/** Movie poster; without one (or if it fails to load), a cover drawn from the title, like the website. */
export function Poster({
  title,
  slug,
  posterUrl,
  certificate,
  style,
  small = false,
}: {
  title: string;
  slug: string;
  posterUrl: string | null;
  certificate?: string | null;
  style?: StyleProp<ViewStyle>;
  small?: boolean;
}) {
  const [broken, setBroken] = useState<string | null>(null);
  const p = posterPalette(slug);
  const initial = title.replace(/[^A-Za-z0-9]/g, "").charAt(0).toUpperCase() || "B";
  // Posters uploaded while developing are saved as http://localhost:8787/...; a phone needs the computer's address.
  const uri = posterUrl?.replace(/^http:\/\/localhost:8787/, API_URL);
  const showImage = !!uri && /^https?:/.test(uri) && broken !== uri;

  return (
    <View style={[s.box, { backgroundColor: p.bg }, style]} accessible accessibilityRole="image" accessibilityLabel={`${title} poster`}>
      {showImage ? (
        <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} onError={() => setBroken(uri)} />
      ) : (
        <>
          <Text style={[s.initial, { color: p.accent, fontSize: small ? 96 : 150, lineHeight: small ? 104 : 160 }]}>{initial}</Text>
          <View style={[s.circle, { backgroundColor: p.accent }]} />
          <Text style={[s.title, small && s.titleSmall]} numberOfLines={3}>
            {title}
          </Text>
        </>
      )}
      {certificate ? <Text style={s.cert}>{certificate}</Text> : null}
    </View>
  );
}

const s = StyleSheet.create({
  box: { aspectRatio: 2 / 3, borderRadius: 12, overflow: "hidden", justifyContent: "flex-end" },
  initial: { position: "absolute", top: -14, right: -8, fontFamily: display, opacity: 0.22 },
  circle: { position: "absolute", top: "38%", left: "-18%", width: "70%", aspectRatio: 1, borderRadius: 999, opacity: 0.14 },
  title: { fontFamily: display, color: c.white, fontSize: 17, lineHeight: 21, padding: 12 },
  titleSmall: { fontSize: 13, lineHeight: 16, padding: 8 },
  cert: { position: "absolute", top: 8, left: 8, backgroundColor: "rgba(7,11,20,0.85)", color: c.fg2, fontSize: 11, fontWeight: "600", borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2, overflow: "hidden" },
});
