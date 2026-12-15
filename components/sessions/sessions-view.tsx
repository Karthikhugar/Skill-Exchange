"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  Calendar,
  CalendarPlus,
  CheckCircle2,
  Clock,
  Coins,
  ExternalLink,
  Filter,
  Plus,
  Star,
  Trash2,
  Video,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import type { Category, CategoryType, UserRole } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input, Label, Textarea } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { PageMotion } from "@/components/shared/motion";
import { EmptyState } from "@/components/shared/data-states";
import {
  CategoryTreePicker,
  type SelectedCategorySummary,
} from "@/components/shared/category-tree-picker";
import { useT } from "@/components/providers/i18n-provider";

interface SlotItem {
  id: string;
  contributor_id: string;
  contributor_name: string;
  category_id: string;
  category_name: string;
  category_ancestors: string[];
  start_at: string;
  end_at: string;
  price_credits: number;
  status: "open" | "booked" | "cancelled";
  custom_meeting_url: string | null;
}

interface BookingItem {
  id: string;
  slot_id: string;
  learner_id: string;
  learner_name: string;
  contributor_id: string;
  contributor_name: string;
  category_name: string;
  start_at: string;
  end_at: string;
  price_credits: number;
  status: "booked" | "completed" | "cancelled" | "no_show" | "disputed";
  meeting_url: string;
  rating: number | null;
  review: string | null;
  dispute_reason: string | null;
}

function formatIcsDate(iso: string) {
  return new Date(iso).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

function downloadIcs(b: BookingItem) {
  const ics = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//SkillExchange//1-on-1 Session//EN",
    "BEGIN:VEVENT",
    `UID:${b.id}@skillexchange`,
    `DTSTAMP:${formatIcsDate(new Date().toISOString())}`,
    `DTSTART:${formatIcsDate(b.start_at)}`,
    `DTEND:${formatIcsDate(b.end_at)}`,
    `SUMMARY:SkillExchange 1:1 — ${b.category_name}`,
    `DESCRIPTION:Mentor: ${b.contributor_name}\\nJoin URL: ${b.meeting_url}`,
    `LOCATION:${b.meeting_url}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");

  const blob = new Blob([ics], { type: "text/calendar;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `skillexchange-session-${b.id.slice(0, 8)}.ics`;
  a.click();
  URL.revokeObjectURL(url);
}

function defaultFutureLocalInput(hoursAhead = 3): string {
  const d = new Date(Date.now() + hoursAhead * 3600 * 1000);
  d.setMinutes(Math.ceil(d.getMinutes() / 15) * 15, 0, 0);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const HOST_SELECTABLE_TYPES: CategoryType[] = ["subject", "module", "topic"];

function getErrMsg(err: unknown, fallback: string): string {
  if (err && typeof err === "object" && "message" in err && typeof (err as { message: unknown }).message === "string") {
    return (err as { message: string }).message;
  }
  return fallback;
}

export function SessionsView({
  userId,
  userRole,
  canHost,
  initialBalance,
  rules,
  rootCategories,
  initialSlots,
  initialBookings,
}: {
  userId: string;
  userRole: UserRole;
  canHost: boolean;
  initialBalance: number;
  rules: {
    minNoticeHours: number;
    freeCancelHours: number;
    autoReleaseHours: number;
    payoutPct: number;
  };
  rootCategories: Category[];
  initialSlots: SlotItem[];
  initialBookings: BookingItem[];
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { t } = useT();

  const initialTab = (searchParams.get("tab") as "browse" | "my" | "host") || "browse";
  const [tab, setTab] = React.useState<"browse" | "my" | "host">(initialTab);
  const [balance, setBalance] = React.useState(initialBalance);
  const [slots, setSlots] = React.useState(initialSlots);
  const [bookings, setBookings] = React.useState(initialBookings);
  const [tz, setTz] = React.useState("Asia/Kolkata");

  React.useEffect(() => {
    setSlots(initialSlots);
  }, [initialSlots]);

  React.useEffect(() => {
    setBookings(initialBookings);
  }, [initialBookings]);

  React.useEffect(() => {
    setBalance(initialBalance);
  }, [initialBalance]);

  React.useEffect(() => {
    try {
      const detected = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (detected) setTz(detected);
    } catch {
      // default Asia/Kolkata
    }
  }, []);

  const fmtTime = React.useCallback(
    (iso: string) =>
      new Intl.DateTimeFormat("en-IN", {
        timeZone: tz,
        dateStyle: "medium",
        timeStyle: "short",
      }).format(new Date(iso)),
    [tz]
  );

  // Browse filters
  const [filterCatId, setFilterCatId] = React.useState("");
  const [filterCatSummary, setFilterCatSummary] =
    React.useState<SelectedCategorySummary | null>(null);
  const [showFilter, setShowFilter] = React.useState(false);

  // Book confirmation modal
  const [bookingSlot, setBookingSlot] = React.useState<SlotItem | null>(null);
  const [bookingBusy, setBookingBusy] = React.useState(false);

  // Complete & rate modal
  const [rateBooking, setRateBooking] = React.useState<BookingItem | null>(null);
  const [rateStars, setRateStars] = React.useState(5);
  const [rateReview, setRateReview] = React.useState("");
  const [rateBusy, setRateBusy] = React.useState(false);

  // Dispute modal
  const [disputeBooking, setDisputeBooking] = React.useState<BookingItem | null>(null);
  const [disputeReason, setDisputeReason] = React.useState("");
  const [disputeBusy, setDisputeBusy] = React.useState(false);

  // Host availability form (initialized client-side to avoid Vercel UTC vs local timezone mismatch)
  const [hostCatId, setHostCatId] = React.useState("");
  const [hostCatSummary, setHostCatSummary] =
    React.useState<SelectedCategorySummary | null>(null);
  const [startLocal, setStartLocal] = React.useState("");
  const [durationMin, setDurationMin] = React.useState(45);
  const [priceCredits, setPriceCredits] = React.useState(40);
  const [weeksCount, setWeeksCount] = React.useState(1);
  const [customUrl, setCustomUrl] = React.useState("");
  const [creatingSlot, setCreatingSlot] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);
  const [nowMs, setNowMs] = React.useState<number>(() => Date.now());

  React.useEffect(() => {
    setNowMs(Date.now());
    setStartLocal((prev) => prev || defaultFutureLocalInput(3));
  }, []);

  const minBookMs = nowMs + rules.minNoticeHours * 3600 * 1000;

  const openSlots = React.useMemo(
    () =>
      slots.filter((s) => {
        if (s.status !== "open") return false;
        if (new Date(s.start_at).getTime() < minBookMs) return false;
        if (filterCatId) {
          const match =
            s.category_id === filterCatId ||
            s.category_ancestors.includes(filterCatId);
          if (!match) return false;
        }
        return true;
      }),
    [slots, minBookMs, filterCatId]
  );

  const myHostSlots = React.useMemo(
    () => slots.filter((s) => s.contributor_id === userId && s.status !== "cancelled"),
    [slots, userId]
  );

  const handleBookConfirm = async () => {
    if (!bookingSlot) return;
    setBookingBusy(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("book_slot", {
        p_slot_id: bookingSlot.id,
      });
      if (error) throw error;
      setBalance((b) => Math.max(0, b - bookingSlot.price_credits));
      setSlots((prev) =>
        prev.map((s) => (s.id === bookingSlot.id ? { ...s, status: "booked" } : s))
      );
      toast.success("1:1 session booked! Jitsi meeting link is ready in My Sessions.");
      setBookingSlot(null);
      setTab("my");
      router.refresh();
    } catch (err) {
      toast.error(getErrMsg(err, "Booking failed."));
    } finally {
      setBookingBusy(false);
    }
  };

  const handleCancelBooking = async (b: BookingItem) => {
    const isLearner = b.learner_id === userId;
    const hoursLeft = (new Date(b.start_at).getTime() - Date.now()) / 3600000;
    const warning = isLearner
      ? hoursLeft >= rules.freeCancelHours
        ? `Cancel for a full ${b.price_credits} credit refund?`
        : `Less than ${rules.freeCancelHours}h before start: late cancellation is non-refundable. Proceed?`
      : "Cancel this session? Learner will receive a full refund and your cancellation count will increase.";

    if (!window.confirm(warning)) return;
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("cancel_booking", {
        p_booking_id: b.id,
      });
      if (error) throw error;
      setBookings((prev) =>
        prev.map((x) => (x.id === b.id ? { ...x, status: "cancelled" } : x))
      );
      if (isLearner && data?.refunded) {
        setBalance((bal) => bal + b.price_credits);
        toast.success(`Session cancelled and ${b.price_credits} credits refunded.`);
      } else {
        toast.success("Session cancelled.");
      }
      router.refresh();
    } catch (err) {
      toast.error(getErrMsg(err, "Cancellation failed."));
    }
  };

  const handleCompleteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rateBooking) return;
    setRateBusy(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("complete_session", {
        p_booking_id: rateBooking.id,
        p_rating: rateStars,
        p_review: rateReview.trim(),
      });
      if (error) throw error;
      setBookings((prev) =>
        prev.map((x) =>
          x.id === rateBooking.id
            ? { ...x, status: "completed", rating: rateStars, review: rateReview.trim() }
            : x
        )
      );
      toast.success("Session marked complete & mentor paid!");
      setRateBooking(null);
      setRateReview("");
      router.refresh();
    } catch (err) {
      toast.error(getErrMsg(err, "Completion failed."));
    } finally {
      setRateBusy(false);
    }
  };

  const handleDisputeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!disputeBooking || disputeReason.trim().length < 8) {
      toast.error("Please provide at least 8 characters describing the issue.");
      return;
    }
    setDisputeBusy(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("dispute_session", {
        p_booking_id: disputeBooking.id,
        p_reason: disputeReason.trim(),
      });
      if (error) throw error;
      setBookings((prev) =>
        prev.map((x) =>
          x.id === disputeBooking.id
            ? { ...x, status: "disputed", dispute_reason: disputeReason.trim() }
            : x
        )
      );
      toast.success("Dispute submitted. Escrow is paused for admin review.");
      setDisputeBooking(null);
      setDisputeReason("");
    } catch (err) {
      toast.error(getErrMsg(err, "Dispute failed."));
    } finally {
      setDisputeBusy(false);
    }
  };

  const handleCreateSlots = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!hostCatId) {
      const msg = "Please select a subject, module, or topic first.";
      setFormError(msg);
      toast.error(msg);
      return;
    }
    if (!startLocal) {
      const msg = "Please select a start date & time.";
      setFormError(msg);
      toast.error(msg);
      return;
    }
    const parsedStart = new Date(startLocal);
    if (Number.isNaN(parsedStart.getTime())) {
      const msg = "Invalid start date & time.";
      setFormError(msg);
      toast.error(msg);
      return;
    }
    if (parsedStart.getTime() <= Date.now() + 30 * 60 * 1000) {
      const msg = "Start time must be at least 30 minutes in the future.";
      setFormError(msg);
      toast.error(msg);
      return;
    }
    if (!Number.isFinite(priceCredits) || priceCredits < 5 || priceCredits > 1000) {
      const msg = "Price must be between 5 and 1000 credits.";
      setFormError(msg);
      toast.error(msg);
      return;
    }
    const trimmedUrl = customUrl.trim();
    if (trimmedUrl && !/^https:\/\//i.test(trimmedUrl)) {
      const msg = "Custom meeting link must start with https:// (or leave blank for Jitsi).";
      setFormError(msg);
      toast.error(msg);
      return;
    }

    setCreatingSlot(true);
    try {
      const isoStart = parsedStart.toISOString();
      const supabase = createClient();
      const { data, error } = await supabase.rpc("create_slots", {
        p_category_id: hostCatId,
        p_start_at: isoStart,
        p_duration_min: durationMin,
        p_price_credits: Math.round(priceCredits),
        p_weeks_count: weeksCount,
        p_custom_meeting_url: trimmedUrl || null,
      });
      if (error) throw error;

      // Immediately reflect newly created slots in local state
      const createdIds: string[] = Array.isArray(data?.slot_ids)
        ? data.slot_ids
        : [];
      if (createdIds.length > 0) {
        const newSlots: SlotItem[] = createdIds.map((id, idx) => {
          const sDate = new Date(parsedStart.getTime() + idx * 7 * 86400 * 1000);
          const eDate = new Date(sDate.getTime() + durationMin * 60 * 1000);
          return {
            id,
            contributor_id: userId,
            contributor_name: "You",
            category_id: hostCatId,
            category_name: hostCatSummary?.name ?? "Curriculum",
            category_ancestors: [],
            start_at: sDate.toISOString(),
            end_at: eDate.toISOString(),
            price_credits: Math.round(priceCredits),
            status: "open",
            custom_meeting_url: trimmedUrl || null,
          };
        });
        setSlots((prev) =>
          [...prev, ...newSlots].sort(
            (a, b) => new Date(a.start_at).getTime() - new Date(b.start_at).getTime()
          )
        );
      }

      toast.success(`Published ${data?.created_count ?? weeksCount} availability slot(s)!`);
      setStartLocal(defaultFutureLocalInput(24));
      setCustomUrl("");
      setFormError(null);
      router.refresh();
    } catch (err) {
      const msg = getErrMsg(err, "Could not create slots.");
      setFormError(msg);
      toast.error(msg);
    } finally {
      setCreatingSlot(false);
    }
  };

  const handleCancelOpenSlot = async (slotId: string) => {
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("cancel_open_slot", {
        p_slot_id: slotId,
      });
      if (error) throw error;
      setSlots((prev) => prev.filter((s) => s.id !== slotId));
      toast.success("Availability slot removed.");
    } catch (err) {
      toast.error(getErrMsg(err, "Could not cancel slot."));
    }
  };

  return (
    <PageMotion className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-indigo-400">
            Live 1:1 Mentoring · {tz}
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">
            {t("nav.sessions")}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Book live 1:1 mentoring with verified contributors. Credits stay in escrow until completion.
          </p>
        </div>
        <Badge tone="outline" className="w-fit px-3 py-1.5 text-xs">
          <Wallet className="h-3.5 w-3.5 text-indigo-400" />
          Balance: {balance} credits
        </Badge>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: "browse" as const, label: `Available Slots (${openSlots.length})` },
          { id: "my" as const, label: `My Sessions (${bookings.length})` },
          ...(userRole === "contributor" || userRole === "admin"
            ? [{ id: "host" as const, label: "My Availability" }]
            : []),
        ].map((item) => (
          <Button
            key={item.id}
            type="button"
            size="sm"
            variant={tab === item.id ? "primary" : "outline"}
            onClick={() => setTab(item.id)}
          >
            {item.label}
          </Button>
        ))}
      </div>

      {/* TAB 1: BROWSE */}
      {tab === "browse" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button
              type="button"
              size="sm"
              variant={filterCatId || showFilter ? "primary" : "outline"}
              onClick={() => setShowFilter((v) => !v)}
            >
              <Filter className="h-3.5 w-3.5" />
              {filterCatSummary ? filterCatSummary.name.slice(0, 28) : "Filter by subject / VTU code"}
            </Button>
            <span className="text-xs text-muted-foreground">
              Free cancellation up to {rules.freeCancelHours}h before start
            </span>
          </div>

          {showFilter && (
            <Card>
              <CardContent className="p-4">
                <CategoryTreePicker
                  mode="single"
                  compact
                  selectableTypes="any"
                  initialRoots={rootCategories}
                  selectedIds={filterCatId ? [filterCatId] : []}
                  selectedSummaries={filterCatSummary ? [filterCatSummary] : []}
                  placeholder="Search VTU subject code or topic..."
                  onChange={(ids, summaries) => {
                    setFilterCatId(ids[0] ?? "");
                    setFilterCatSummary(summaries[0] ?? null);
                  }}
                />
              </CardContent>
            </Card>
          )}

          {openSlots.length === 0 ? (
            <EmptyState
              icon={<Calendar className="h-6 w-6" />}
              title="No open slots right now"
              description="Verified contributors publish weekly mentoring slots here. Check back soon or post a doubt bounty."
              action={
                <Button size="sm" variant="outline" asChild>
                  <Link href="/doubts">Post a Doubt Bounty</Link>
                </Button>
              }
            />
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {openSlots.map((slot) => {
                const durMin = Math.round(
                  (new Date(slot.end_at).getTime() - new Date(slot.start_at).getTime()) /
                    60000
                );
                const isOwn = slot.contributor_id === userId;
                return (
                  <Card key={slot.id} className="flex flex-col justify-between">
                    <CardContent className="space-y-3 p-5">
                      <div className="flex items-center justify-between gap-2">
                        <Badge tone="brand">
                          <Coins className="h-3 w-3" />
                          {slot.price_credits} credits
                        </Badge>
                        <Badge tone="outline">
                          <Clock className="h-3 w-3" />
                          {durMin} min
                        </Badge>
                      </div>
                      <div>
                        <p className="text-xs font-medium text-indigo-400 truncate">
                          {slot.category_name}
                        </p>
                        <h3 className="mt-1 text-base font-semibold">
                          Mentor: {slot.contributor_name}
                        </h3>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {fmtTime(slot.start_at)}
                        </p>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        className="w-full"
                        disabled={isOwn}
                        onClick={() => setBookingSlot(slot)}
                      >
                        {isOwn ? "Your slot" : `Book for ${slot.price_credits} credits`}
                      </Button>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: MY SESSIONS */}
      {tab === "my" && (
        <div className="space-y-3">
          {bookings.length === 0 ? (
            <EmptyState
              icon={<Video className="h-6 w-6" />}
              title="No booked sessions yet"
              description="Browse open mentor slots to schedule your first 1:1 session."
              action={
                <Button size="sm" onClick={() => setTab("browse")}>
                  Browse open slots
                </Button>
              }
            />
          ) : (
            bookings.map((b) => {
              const isLearner = b.learner_id === userId;
              const startMs = new Date(b.start_at).getTime();
              const joinActive =
                b.status === "booked" && Date.now() >= startMs - 10 * 60 * 1000;

              return (
                <Card key={b.id}>
                  <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge
                          tone={
                            b.status === "completed"
                              ? "success"
                              : b.status === "disputed"
                                ? "warning"
                                : b.status === "cancelled"
                                  ? "danger"
                                  : "brand"
                          }
                          className="capitalize"
                        >
                          {b.status}
                        </Badge>
                        <Badge tone="outline">{b.price_credits} credits</Badge>
                        <span className="text-xs text-muted-foreground">
                          {fmtTime(b.start_at)}
                        </span>
                      </div>
                      <p className="text-sm font-semibold">{b.category_name}</p>
                      <p className="text-xs text-muted-foreground">
                        {isLearner
                          ? `Mentor: ${b.contributor_name}`
                          : `Learner: ${b.learner_name}`}
                      </p>
                      {b.rating && (
                        <p className="inline-flex items-center gap-1 text-xs text-amber-400">
                          <Star className="h-3.5 w-3.5 fill-amber-400" />
                          Rated {b.rating}/5 {b.review ? `· "${b.review}"` : ""}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {b.status === "booked" && (
                        <>
                          <Button
                            type="button"
                            size="sm"
                            disabled={!joinActive}
                            title={
                              joinActive
                                ? "Join meeting room"
                                : "Join activates 10 minutes before start"
                            }
                            onClick={() =>
                              window.open(b.meeting_url, "_blank", "noopener,noreferrer")
                            }
                          >
                            <Video className="h-3.5 w-3.5" />
                            {joinActive ? "Join room" : "Opens 10m before"}
                            <ExternalLink className="h-3 w-3" />
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => downloadIcs(b)}
                          >
                            <CalendarPlus className="h-3.5 w-3.5" />
                            .ics
                          </Button>
                          {isLearner && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setRateBooking(b);
                                setRateStars(5);
                              }}
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Complete &amp; Rate
                            </Button>
                          )}
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => void handleCancelBooking(b)}
                          >
                            Cancel
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => setDisputeBooking(b)}
                          >
                            <AlertTriangle className="h-3.5 w-3.5" />
                            Dispute
                          </Button>
                        </>
                      )}
                    </div>
                  </CardContent>
                </Card>
              );
            })
          )}
        </div>
      )}

      {/* TAB 3: HOST AVAILABILITY */}
      {tab === "host" && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Add Availability Slots</CardTitle>
            </CardHeader>
            <CardContent>
              {!canHost ? (
                <EmptyState
                  icon={<Video className="h-5 w-5" />}
                  title="1 approved lesson required"
                  description="Upload and get at least 1 lesson video approved before offering paid 1:1 sessions."
                  action={
                    <Button size="sm" asChild>
                      <Link href="/upload">Upload a lesson</Link>
                    </Button>
                  }
                />
              ) : (
                <form onSubmit={handleCreateSlots} noValidate className="space-y-4">
                  <div className="space-y-1.5">
                    <Label>Subject / Topic</Label>
                    <CategoryTreePicker
                      mode="single"
                      compact
                      selectableTypes={HOST_SELECTABLE_TYPES}
                      initialRoots={rootCategories}
                      selectedIds={hostCatId ? [hostCatId] : []}
                      selectedSummaries={hostCatSummary ? [hostCatSummary] : []}
                      placeholder="Search VTU code or subject..."
                      onChange={(ids, summaries) => {
                        setHostCatId(ids[0] ?? "");
                        setHostCatSummary(summaries[0] ?? null);
                        setFormError(null);
                      }}
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="slot-start">Start date &amp; time ({tz})</Label>
                      <Input
                        id="slot-start"
                        type="datetime-local"
                        value={startLocal}
                        onChange={(e) => {
                          setStartLocal(e.target.value);
                          setFormError(null);
                        }}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="slot-dur">Duration (minutes)</Label>
                      <select
                        id="slot-dur"
                        value={durationMin}
                        onChange={(e) => setDurationMin(Number(e.target.value))}
                        className="h-11 w-full rounded-xl border border-input bg-background px-3 text-sm"
                      >
                        <option value={30}>30 minutes</option>
                        <option value={45}>45 minutes</option>
                        <option value={60}>60 minutes</option>
                        <option value={90}>90 minutes</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="slot-price">Price (credits)</Label>
                      <Input
                        id="slot-price"
                        type="number"
                        min={5}
                        max={1000}
                        value={priceCredits}
                        onChange={(e) => setPriceCredits(Number(e.target.value))}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="slot-weeks">Repeat weekly</Label>
                      <select
                        id="slot-weeks"
                        value={weeksCount}
                        onChange={(e) => setWeeksCount(Number(e.target.value))}
                        className="h-11 w-full rounded-xl border border-input bg-background px-3 text-sm"
                      >
                        <option value={1}>One-time slot</option>
                        <option value={2}>2 consecutive weeks</option>
                        <option value={4}>4 consecutive weeks</option>
                        <option value={8}>8 consecutive weeks</option>
                      </select>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="slot-url">
                      Custom meeting link (optional — auto-generates Jitsi Meet if blank)
                    </Label>
                    <Input
                      id="slot-url"
                      type="url"
                      value={customUrl}
                      onChange={(e) => setCustomUrl(e.target.value)}
                      placeholder="https://meet.jit.si/..."
                    />
                  </div>

                  <p className="text-xs text-muted-foreground">
                    You earn {rules.payoutPct}% ({Math.floor((priceCredits * rules.payoutPct) / 100)} credits) upon session completion. Learners can book slots starting at least {rules.minNoticeHours}h from now.
                  </p>

                  {formError && (
                    <div
                      role="alert"
                      className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300"
                    >
                      {formError}
                    </div>
                  )}

                  <Button type="submit" loading={creatingSlot} className="w-full">
                    <Plus className="h-4 w-4" />
                    Publish availability
                  </Button>
                </form>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                Your Published Slots ({myHostSlots.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {myHostSlots.length === 0 ? (
                <p className="py-6 text-center text-xs text-muted-foreground">
                  No upcoming slots published yet.
                </p>
              ) : (
                myHostSlots.map((s) => (
                  <div
                    key={s.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-border/70 p-3 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold truncate">{s.category_name}</p>
                      <p className="text-muted-foreground">
                        {fmtTime(s.start_at)} · {s.price_credits} cr
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <Badge tone={s.status === "booked" ? "success" : "outline"}>
                        {s.status}
                      </Badge>
                      {s.status === "open" && (
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          aria-label="Cancel slot"
                          onClick={() => void handleCancelOpenSlot(s.id)}
                        >
                          <Trash2 className="h-3.5 w-3.5 text-rose-400" />
                        </Button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* Book Confirmation Dialog */}
      <Dialog
        open={bookingSlot !== null}
        onOpenChange={(o) => !o && setBookingSlot(null)}
      >
        <DialogContent>
          <DialogTitle>Confirm 1:1 Session Booking</DialogTitle>
          <DialogDescription>
            Credits are held safely in escrow and released after your session.
          </DialogDescription>
          {bookingSlot && (
            <div className="mt-4 space-y-3 text-sm">
              <div className="rounded-xl border border-border/70 bg-muted/20 p-3.5 space-y-1">
                <p className="font-semibold">{bookingSlot.category_name}</p>
                <p className="text-xs text-muted-foreground">
                  Mentor: {bookingSlot.contributor_name}
                </p>
                <p className="text-xs text-muted-foreground">
                  Time: {fmtTime(bookingSlot.start_at)}
                </p>
              </div>
              <div className="flex justify-between text-xs">
                <span>Session price</span>
                <span className="font-semibold">{bookingSlot.price_credits} credits</span>
              </div>
              <div className="flex justify-between text-xs">
                <span>Balance after booking</span>
                <span
                  className={cn(
                    "font-semibold",
                    balance - bookingSlot.price_credits < 0
                      ? "text-rose-400"
                      : "text-emerald-400"
                  )}
                >
                  {balance - bookingSlot.price_credits} credits
                </span>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setBookingSlot(null)}
                >
                  Cancel
                </Button>
                {balance < bookingSlot.price_credits ? (
                  <Button asChild>
                    <Link href="/wallet">Buy credits</Link>
                  </Button>
                ) : (
                  <Button
                    type="button"
                    loading={bookingBusy}
                    onClick={() => void handleBookConfirm()}
                  >
                    Confirm &amp; Escrow {bookingSlot.price_credits} cr
                  </Button>
                )}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Complete & Rate Dialog */}
      <Dialog
        open={rateBooking !== null}
        onOpenChange={(o) => !o && setRateBooking(null)}
      >
        <DialogContent>
          <DialogTitle>Complete &amp; Rate Session</DialogTitle>
          <DialogDescription>
            Confirming completion releases {rules.payoutPct}% of the escrowed credits to your mentor.
          </DialogDescription>
          <form onSubmit={handleCompleteSubmit} className="mt-4 space-y-4">
            <div className="flex items-center gap-1.5">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setRateStars(n)}
                  aria-label={`Rate ${n} stars`}
                  className="p-1 cursor-pointer"
                >
                  <Star
                    className={cn(
                      "h-6 w-6",
                      n <= rateStars
                        ? "fill-amber-400 text-amber-400"
                        : "text-muted-foreground"
                    )}
                  />
                </button>
              ))}
            </div>
            <Textarea
              rows={3}
              value={rateReview}
              onChange={(e) => setRateReview(e.target.value)}
              placeholder="Optional feedback for your mentor..."
            />
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setRateBooking(null)}
              >
                Cancel
              </Button>
              <Button type="submit" loading={rateBusy}>
                Confirm completion
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Dispute Dialog */}
      <Dialog
        open={disputeBooking !== null}
        onOpenChange={(o) => !o && setDisputeBooking(null)}
      >
        <DialogContent>
          <DialogTitle>Dispute 1:1 Session</DialogTitle>
          <DialogDescription>
            Escrow will stay frozen until an admin reviews and resolves the dispute.
          </DialogDescription>
          <form onSubmit={handleDisputeSubmit} className="mt-4 space-y-4">
            <Textarea
              rows={3}
              value={disputeReason}
              onChange={(e) => setDisputeReason(e.target.value)}
              placeholder="Describe what went wrong (e.g. mentor did not join after 15 mins)..."
            />
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setDisputeBooking(null)}
              >
                Cancel
              </Button>
              <Button type="submit" loading={disputeBusy}>
                Submit dispute
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </PageMotion>
  );
}
