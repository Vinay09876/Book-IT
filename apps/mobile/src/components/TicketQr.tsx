import { memo } from "react";
import { View } from "react-native";
import { encode } from "uqr";
import { ticketQrPayload } from "@bookit/shared";

/** QR code for the theatre's entry scanner. Drawn from plain boxes, so it needs no internet. */
export const TicketQr = memo(function TicketQr({ ticketCode, size = 216 }: { ticketCode: string; size?: number }) {
  const { data, size: n } = encode(ticketQrPayload(ticketCode), { ecc: "M", border: 2 });
  const px = size / n;
  // Neighbouring dark squares are one box, a touch taller than its row: no thin lines between them.
  const boxes: { x: number; y: number; w: number }[] = [];
  data.forEach((row, y) =>
    row.forEach((on, x) => {
      const last = boxes.at(-1);
      if (!on) return;
      if (last?.y === y && last.x + last.w === x) last.w++;
      else boxes.push({ x, y, w: 1 });
    }),
  );
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={`Ticket QR code for booking ${ticketCode}`} style={{ backgroundColor: "#fff", borderRadius: 12, padding: 6 }}>
      <View style={{ width: size, height: size }}>
        {boxes.map((b) => (
          <View key={`${b.x}-${b.y}`} style={{ position: "absolute", left: b.x * px, top: b.y * px, width: b.w * px, height: px + 0.7, backgroundColor: "#000" }} />
        ))}
      </View>
    </View>
  );
});
