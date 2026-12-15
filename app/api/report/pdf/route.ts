import { NextRequest, NextResponse } from "next/server";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { createClient } from "@/lib/supabase/server";

function safePdfText(input: unknown): string {
  return String(input ?? "")
    .replace(/[^\x20-\x7E]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export async function GET(request: NextRequest) {
  const periodRaw = request.nextUrl.searchParams.get("period") || "30d";
  const period = ["30d", "90d", "all"].includes(periodRaw) ? periodRaw : "30d";

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data: report, error } = await supabase.rpc("get_my_progress_report", {
    p_period: period,
  });

  if (error || !report) {
    return NextResponse.json(
      { error: error?.message || "Could not generate report" },
      { status: 500 }
    );
  }

  const pdfDoc = await PDFDocument.create();
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const PAGE_W = 595.28; // A4 portrait width
  const PAGE_H = 841.89; // A4 portrait height
  const MARGIN = 44;

  let page = pdfDoc.addPage([PAGE_W, PAGE_H]);
  let y = PAGE_H - MARGIN;

  const ensureSpace = (needed: number) => {
    if (y - needed < MARGIN + 32) {
      page = pdfDoc.addPage([PAGE_W, PAGE_H]);
      y = PAGE_H - MARGIN;
    }
  };

  const drawHeading = (text: string) => {
    ensureSpace(30);
    y -= 8;
    page.drawText(safePdfText(text), {
      x: MARGIN,
      y,
      size: 13,
      font: fontBold,
      color: rgb(0.24, 0.25, 0.65),
    });
    y -= 6;
    page.drawLine({
      start: { x: MARGIN, y },
      end: { x: PAGE_W - MARGIN, y },
      thickness: 0.7,
      color: rgb(0.84, 0.86, 0.92),
    });
    y -= 16;
  };

  const drawLine = (label: string, value: string) => {
    ensureSpace(16);
    page.drawText(safePdfText(label), {
      x: MARGIN,
      y,
      size: 10,
      font: fontBold,
      color: rgb(0.18, 0.2, 0.28),
    });
    page.drawText(safePdfText(value), {
      x: MARGIN + 175,
      y,
      size: 10,
      font: fontRegular,
      color: rgb(0.22, 0.24, 0.32),
    });
    y -= 16;
  };

  // Header Banner
  page.drawRectangle({
    x: 0,
    y: PAGE_H - 86,
    width: PAGE_W,
    height: 86,
    color: rgb(0.13, 0.15, 0.28),
  });
  page.drawText("SkillExchange — Progress Report", {
    x: MARGIN,
    y: PAGE_H - 42,
    size: 19,
    font: fontBold,
    color: rgb(1, 1, 1),
  });
  const periodLabel =
    period === "30d" ? "Last 30 Days" : period === "90d" ? "Last 90 Days" : "All Time";
  const genDate = new Date().toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  page.drawText(
    safePdfText(`Period: ${periodLabel}  |  Generated: ${genDate}`),
    {
      x: MARGIN,
      y: PAGE_H - 64,
      size: 10,
      font: fontRegular,
      color: rgb(0.78, 0.81, 0.96),
    }
  );
  y = PAGE_H - 110;

  // Profile Section
  drawHeading("Learner Profile");
  drawLine("Name:", report.profile?.display_name || "Learner");
  drawLine("Role:", String(report.profile?.role || "learner").toUpperCase());
  drawLine("Track / Board:", report.profile?.education_level || "Not set");
  drawLine("Preferred Language:", report.profile?.language_pref || "English");

  // Learning Activity Summary
  const l = report.learner || {};
  const g = l.gamification || {};
  drawHeading("Learning & Engagement Summary");
  drawLine("Lessons Unlocked / Watched:", `${l.lessons_unlocked ?? 0} unlocked  |  ${l.lessons_watched ?? 0} watched (${l.watch_minutes ?? 0} min)`);
  drawLine("Ratings Given:", String(l.ratings_given ?? 0));
  drawLine("Doubts Asked / Answered:", `${l.doubts_asked ?? 0} asked  |  ${l.doubts_answered ?? 0} answered`);
  drawLine("1:1 Sessions Attended:", String(l.sessions_attended ?? 0));
  drawLine("Credits Earned / Spent:", `+${l.credits_earned ?? 0} earned  |  -${l.credits_spent ?? 0} spent  (Balance: ${l.current_balance ?? 0})`);
  drawLine("XP, Level & Streak:", `Level ${g.level ?? 1} (${g.xp ?? 0} XP)  |  Streak: ${g.current_streak ?? 0}d (Best ${g.longest_streak ?? 0}d)`);
  drawLine("Badges & Certificates:", `${g.badges_count ?? 0} badges  |  ${g.certificates_count ?? 0} certificates`);

  // Strengths & Weak Topics
  drawHeading("Topic Strengths & Areas to Improve");
  const strengths: { topic: string; avg_score: number }[] = l.strengths || [];
  const weak: { topic: string; avg_score: number }[] = l.weak_topics || [];
  drawLine(
    "Strong Topics (>= 70%):",
    strengths.length > 0
      ? strengths.map((s) => `${s.topic} (${s.avg_score}%)`).join(", ").slice(0, 85)
      : "No assessments >= 70% in this period"
  );
  drawLine(
    "Needs Practice (< 70%):",
    weak.length > 0
      ? weak.map((w) => `${w.topic} (${w.avg_score}%)`).join(", ").slice(0, 85)
      : "None flagged in this period"
  );

  // Test Attempts Table
  const attempts: {
    test_title: string;
    total: number;
    status: string;
    created_at: string;
  }[] = l.test_attempts || [];
  drawHeading(`Skill Test Attempts (${attempts.length})`);
  if (attempts.length === 0) {
    drawLine("Attempts:", "No skill tests taken during this period.");
  } else {
    for (const a of attempts.slice(0, 20)) {
      ensureSpace(16);
      const dt = new Date(a.created_at).toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
      });
      page.drawText(safePdfText(a.test_title).slice(0, 46), {
        x: MARGIN,
        y,
        size: 9.5,
        font: fontRegular,
        color: rgb(0.15, 0.17, 0.24),
      });
      page.drawText(safePdfText(`${a.total}/100 (${a.status}) — ${dt}`), {
        x: MARGIN + 280,
        y,
        size: 9.5,
        font: fontBold,
        color: rgb(0.2, 0.25, 0.45),
      });
      y -= 15;
    }
  }

  // Contributor Section (if applicable)
  if (report.contributor) {
    const c = report.contributor;
    drawHeading("Contributor Teaching Summary");
    drawLine("Lesson Uploads:", `${c.uploads_total ?? 0} total (${c.uploads_approved ?? 0} approved, ${c.uploads_pending ?? 0} pending)`);
    drawLine("Average Rating:", `${c.avg_rating ?? 0}/5 across ${c.total_ratings ?? 0} ratings`);
    drawLine("Teaching Earnings:", `+${c.earnings_credits ?? 0} credits`);
    drawLine("1:1 Sessions Taught:", String(c.sessions_taught ?? 0));
  }

  // Footer with page numbers on every page
  const pages = pdfDoc.getPages();
  const totalPages = pages.length;
  pages.forEach((p, idx) => {
    p.drawLine({
      start: { x: MARGIN, y: 34 },
      end: { x: PAGE_W - MARGIN, y: 34 },
      thickness: 0.5,
      color: rgb(0.85, 0.87, 0.92),
    });
    p.drawText("SkillExchange Peer-Verified Learning Report", {
      x: MARGIN,
      y: 20,
      size: 8.5,
      font: fontRegular,
      color: rgb(0.45, 0.48, 0.56),
    });
    p.drawText(`Page ${idx + 1} of ${totalPages}`, {
      x: PAGE_W - MARGIN - 55,
      y: 20,
      size: 8.5,
      font: fontRegular,
      color: rgb(0.45, 0.48, 0.56),
    });
  });

  const pdfBytes = await pdfDoc.save();
  return new NextResponse(Buffer.from(pdfBytes), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="skillexchange-progress-report-${period}.pdf"`,
      "Cache-Control": "no-store",
    },
  });
}
