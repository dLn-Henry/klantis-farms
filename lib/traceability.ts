// Batch page addresses and QR codes.
import QRCode from "qrcode";

export function batchUrl(code: string): string {
  return `${(process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/+$/, "")}/traceability/${encodeURIComponent(code)}`;
}

/** A QR code can't work without the site's full address. */
export async function batchQr(code: string): Promise<string | null> {
  if (!/^https?:\/\//.test(process.env.NEXT_PUBLIC_SITE_URL ?? "")) return null;
  return QRCode.toString(batchUrl(code), { type: "svg", margin: 1, errorCorrectionLevel: "M" });
}
