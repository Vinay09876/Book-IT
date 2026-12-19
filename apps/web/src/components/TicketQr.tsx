import { encode } from "uqr";
import { ticketQrPayload } from "@bookit/shared";

/** QR code for the theatre's entry scanner. Drawn as one SVG path: crisp at any size, no image request. */
export function TicketQr({ ticketCode, className }: { ticketCode: string; className?: string }) {
  const { data, size } = encode(ticketQrPayload(ticketCode), { ecc: "M", border: 2 });
  let d = "";
  data.forEach((row, y) =>
    row.forEach((on, x) => {
      if (on) d += `M${x} ${y}h1v1h-1z`;
    }),
  );
  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label={`Ticket QR code for booking ${ticketCode}`}
      shapeRendering="crispEdges"
      className={className}
    >
      <rect width={size} height={size} fill="#fff" />
      <path d={d} fill="#000" />
    </svg>
  );
}
