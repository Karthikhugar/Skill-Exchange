import { NextRequest, NextResponse } from "next/server";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import QRCode from "qrcode";
import { createClient } from "@/lib/supabase/server";
import { buildSiteUrl } from "@/lib/site-url";
import { checkVerifyRateLimit } from "@/lib/verify-rate-limit";
import type { PublicCertificateVerification } from "@/lib/types";

export const runtime = "nodejs";

function sanitizePdfText(text: string): string {
  // Standard PDF Helvetica supports WinAnsi (Latin-1); strip unsupported glyphs safely
  return text.replace(/[^\x20-\x7E\xA0-\xFF]/g, "").trim();
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ code: string }> }
) {
  const { code } = await context.params;
  const cleanCode = (code || "").trim().toUpperCase();

  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "unknown";
  const rl = checkVerifyRateLimit(`pdf:${ip}`);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many certificate requests. Please wait a moment." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  if (!/^[A-HJ-KM-NP-Z2-9]{10}$/.test(cleanCode)) {
    return NextResponse.json({ error: "Invalid certificate code" }, { status: 400 });
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("verify_certificate", {
    p_code: cleanCode,
  });

  if (error || !data) {
    return NextResponse.json(
      { error: "Could not verify certificate" },
      { status: 500 }
    );
  }

  const cert = data as PublicCertificateVerification;
  if (cert.status === "not_found") {
    return NextResponse.json({ error: "Certificate not found" }, { status: 404 });
  }
  if (cert.status === "revoked") {
    return NextResponse.json(
      { error: "This certificate has been revoked and cannot be downloaded." },
      { status: 410 }
    );
  }

  const verifyUrl = buildSiteUrl(`/verify/${cert.code}`);
  const qrBuffer = await QRCode.toBuffer(verifyUrl, {
    type: "png",
    width: 240,
    margin: 1,
    color: {
      dark: "#1E1B4B",
      light: "#FFFFFF",
    },
  });

  // Landscape A4: 841.89 x 595.28 pt
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(`SkillExchange Certificate - ${cert.code}`);
  pdfDoc.setAuthor("SkillExchange");

  const page = pdfDoc.addPage([841.89, 595.28]);
  const { width, height } = page.getSize();

  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontMono = await pdfDoc.embedFont(StandardFonts.CourierBold);

  const indigo = rgb(0.31, 0.275, 0.898); // #4F46E5
  const slate900 = rgb(0.059, 0.09, 0.165);
  const slate600 = rgb(0.278, 0.333, 0.412);
  const slate400 = rgb(0.58, 0.639, 0.722);
  const borderLight = rgb(0.886, 0.91, 0.941);
  const bgSoft = rgb(0.988, 0.99, 0.998);
  const emeraldBg = rgb(0.925, 0.992, 0.961);
  const emeraldText = rgb(0.024, 0.373, 0.275);

  // Subtle background
  page.drawRectangle({
    x: 0,
    y: 0,
    width,
    height,
    color: bgSoft,
  });

  // Outer indigo frame + inner hairline frame
  page.drawRectangle({
    x: 28,
    y: 28,
    width: width - 56,
    height: height - 56,
    borderColor: indigo,
    borderWidth: 2,
  });
  page.drawRectangle({
    x: 38,
    y: 38,
    width: width - 76,
    height: height - 76,
    borderColor: borderLight,
    borderWidth: 1,
  });

  // Top indigo accent strip
  page.drawRectangle({
    x: 38,
    y: height - 46,
    width: width - 76,
    height: 8,
    color: indigo,
  });

  // Header brand
  page.drawText("SKILLEXCHANGE", {
    x: 68,
    y: height - 92,
    size: 16,
    font: fontBold,
    color: indigo,
  });
  page.drawText("VERIFIED SKILL CREDENTIAL", {
    x: 68,
    y: height - 110,
    size: 9,
    font: fontBold,
    color: slate400,
  });

  // Verified status pill top-right
  const pillW = 128;
  const pillH = 26;
  page.drawRectangle({
    x: width - 68 - pillW,
    y: height - 104,
    width: pillW,
    height: pillH,
    color: emeraldBg,
    borderColor: rgb(0.655, 0.953, 0.816),
    borderWidth: 1,
  });
  const verifiedLabel = "VERIFIED CREDENTIAL";
  const vlWidth = fontBold.widthOfTextAtSize(verifiedLabel, 8.5);
  page.drawText(verifiedLabel, {
    x: width - 68 - pillW + (pillW - vlWidth) / 2,
    y: height - 94,
    size: 8.5,
    font: fontBold,
    color: emeraldText,
  });

  // Helper for centered text
  const drawCentered = (
    text: string,
    y: number,
    size: number,
    font: typeof fontBold,
    color: ReturnType<typeof rgb>
  ) => {
    const safe = sanitizePdfText(text);
    const tw = font.widthOfTextAtSize(safe, size);
    page.drawText(safe, {
      x: (width - tw) / 2,
      y,
      size,
      font,
      color,
    });
  };

  drawCentered("CERTIFICATE OF ACHIEVEMENT", height - 172, 13, fontBold, indigo);
  drawCentered(
    "This certifies that",
    height - 208,
    13,
    fontRegular,
    slate600
  );

  const recipientName = cert.recipient_name || "SkillExchange Learner";
  const nameSize = recipientName.length > 28 ? 28 : 34;
  drawCentered(recipientName, height - 258, nameSize, fontBold, slate900);

  // Subtle horizontal rule under name
  page.drawLine({
    start: { x: width / 2 - 170, y: height - 274 },
    end: { x: width / 2 + 170, y: height - 274 },
    thickness: 1,
    color: borderLight,
  });

  drawCentered(
    "has successfully passed the verified peer assessment for",
    height - 304,
    13,
    fontRegular,
    slate600
  );

  const skillTitle = cert.skill_title || "Skill Assessment";
  const skillSize = skillTitle.length > 44 ? 18 : 22;
  drawCentered(skillTitle, height - 340, skillSize, fontBold, slate900);

  // Score & Issue Date bar
  const issuedDate = cert.issued_at
    ? new Date(cert.issued_at).toLocaleDateString("en-IN", {
        day: "numeric",
        month: "long",
        year: "numeric",
      })
    : "";
  const scoreText = `Assessment Score: ${Number(cert.score ?? 0).toFixed(1)} / 100   |   Issued: ${issuedDate}`;
  drawCentered(scoreText, height - 382, 11.5, fontBold, slate600);

  // Footer separator
  page.drawLine({
    start: { x: 68, y: 158 },
    end: { x: width - 68, y: 158 },
    thickness: 1,
    color: borderLight,
  });

  // Footer left: Serial code + Verification URL
  page.drawText("CREDENTIAL SERIAL", {
    x: 68,
    y: 132,
    size: 8.5,
    font: fontBold,
    color: slate400,
  });
  page.drawText(cert.code || cleanCode, {
    x: 68,
    y: 110,
    size: 15,
    font: fontMono,
    color: slate900,
  });
  page.drawText("Verify authenticity online:", {
    x: 68,
    y: 86,
    size: 9,
    font: fontRegular,
    color: slate600,
  });
  page.drawText(sanitizePdfText(verifyUrl), {
    x: 68,
    y: 70,
    size: 9,
    font: fontRegular,
    color: indigo,
  });

  // Footer center: Signature line
  const sigX = width / 2 - 70;
  page.drawLine({
    start: { x: sigX, y: 100 },
    end: { x: sigX + 160, y: 100 },
    thickness: 1,
    color: slate400,
  });
  page.drawText("SkillExchange Verification Board", {
    x: sigX + 6,
    y: 84,
    size: 9.5,
    font: fontBold,
    color: slate600,
  });
  page.drawText("Peer-Verified Assessment Authority", {
    x: sigX + 6,
    y: 70,
    size: 8.5,
    font: fontRegular,
    color: slate400,
  });

  // Footer right: QR code
  const qrImage = await pdfDoc.embedPng(qrBuffer);
  const qrSize = 86;
  page.drawRectangle({
    x: width - 68 - qrSize - 6,
    y: 62,
    width: qrSize + 12,
    height: qrSize + 12,
    color: rgb(1, 1, 1),
    borderColor: borderLight,
    borderWidth: 1,
  });
  page.drawImage(qrImage, {
    x: width - 68 - qrSize,
    y: 68,
    width: qrSize,
    height: qrSize,
  });
  page.drawText("Scan to verify", {
    x: width - 68 - qrSize + 14,
    y: 50,
    size: 8,
    font: fontRegular,
    color: slate400,
  });

  const pdfBytes = await pdfDoc.save();

  return new NextResponse(Buffer.from(pdfBytes), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="SkillExchange-Certificate-${cert.code}.pdf"`,
      "Cache-Control": "no-store",
    },
  });
}
