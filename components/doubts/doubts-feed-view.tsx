"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Clock,
  Coins,
  Filter,
  HelpCircle,
  MessageSquare,
  Plus,
  Search,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import type { Category, UserRole } from "@/lib/types";
import { cn, timeAgo } from "@/lib/utils";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input, Label, Textarea } from "@/components/ui/input";
import { Slider } from "@/components/ui/popover";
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

export interface DoubtFeedItem {
  id: string;
  asker_id: string;
  asker_name: string;
  category_id: string;
  category_name: string;
  category_ancestors: string[];
  title: string;
  body: string;
  bounty: number;
  status: "open" | "answered" | "resolved" | "expired" | "cancelled";
  expires_at: string;
  created_at: string;
  answers_count: number;
}

const STATUS_TONE: Record<
  DoubtFeedItem["status"],
  "brand" | "warning" | "success" | "outline" | "danger"
> = {
  open: "brand",
  answered: "warning",
  resolved: "success",
  expired: "outline",
  cancelled: "danger",
};

export function DoubtsFeedView({
  userId,
  userRole,
  initialBalance,
  bountyMin,
  bountyMax,
  bountyExpiryDays,
  rootCategories,
  initialDoubts,
}: {
  userId: string;
  userRole: UserRole;
  initialBalance: number;
  bountyMin: number;
  bountyMax: number;
  bountyExpiryDays: number;
  rootCategories: Category[];
  initialDoubts: DoubtFeedItem[];
}) {
  const router = useRouter();
  const { t } = useT();
  const [doubts, setDoubts] = React.useState(initialDoubts);
  const [balance, setBalance] = React.useState(initialBalance);

  // Filters
  const [search, setSearch] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState<string>("all");
  const [onlyMine, setOnlyMine] = React.useState(false);
  const [sortBy, setSortBy] = React.useState<"newest" | "bounty">("bounty");
  const [filterCatId, setFilterCatId] = React.useState("");
  const [filterCatSummary, setFilterCatSummary] =
    React.useState<SelectedCategorySummary | null>(null);
  const [showCatFilter, setShowCatFilter] = React.useState(false);

  // Post modal state
  const [postOpen, setPostOpen] = React.useState(false);
  const [title, setTitle] = React.useState("");
  const [body, setBody] = React.useState("");
  const [bounty, setBounty] = React.useState(Math.min(25, Math.max(bountyMin, 10)));
  const [postCatId, setPostCatId] = React.useState("");
  const [postCatSummary, setPostCatSummary] =
    React.useState<SelectedCategorySummary | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return doubts
      .filter((d) => {
        if (onlyMine && d.asker_id !== userId) return false;
        if (statusFilter !== "all" && d.status !== statusFilter) return false;
        if (filterCatId) {
          const match =
            d.category_id === filterCatId ||
            d.category_ancestors.includes(filterCatId);
          if (!match) return false;
        }
        if (q) {
          const hay = `${d.title} ${d.body} ${d.category_name} ${d.asker_name}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === "bounty") {
          if (b.bounty !== a.bounty) return b.bounty - a.bounty;
        }
        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      });
  }, [doubts, search, statusFilter, onlyMine, sortBy, filterCatId, userId]);

  const handlePostDoubt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (title.trim().length < 6) {
      toast.error("Title must be at least 6 characters.");
      return;
    }
    if (body.trim().length < 10) {
      toast.error("Please describe your doubt in at least 10 characters.");
      return;
    }
    if (!postCatId) {
      toast.error("Please choose a subject or topic.");
      return;
    }
    if (bounty > balance) {
      toast.error("Insufficient credits. Top up in your wallet first.");
      return;
    }
    setSubmitting(true);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("post_doubt", {
        p_category_id: postCatId,
        p_title: title.trim(),
        p_body: body.trim(),
        p_bounty: bounty,
      });
      if (error) throw error;
      setBalance((b) => Math.max(0, b - bounty));
      toast.success(`Doubt posted with ${bounty} credits held in escrow.`);
      setPostOpen(false);
      setTitle("");
      setBody("");
      setPostCatId("");
      setPostCatSummary(null);
      if (data?.doubt_id) {
        router.push(`/doubts/${data.doubt_id}`);
        router.refresh();
      } else {
        router.refresh();
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not post doubt.");
    } finally {
      setSubmitting(false);
    }
  };

  const canAnswer = userRole === "contributor" || userRole === "admin";
  const balanceAfter = balance - bounty;

  return (
    <PageMotion className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-indigo-400">
            Peer Q&amp;A Marketplace
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">
            {t("nav.doubts")}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {canAnswer
              ? "Answer learner doubts accurately to earn escrowed credit bounties."
              : "Attach a credit bounty to your toughest questions and get verified contributor answers."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="outline" className="px-3 py-1.5 text-xs">
            <Wallet className="h-3.5 w-3.5 text-indigo-400" />
            Balance: {balance} credits
          </Badge>
          <Button type="button" onClick={() => setPostOpen(true)}>
            <Plus className="h-4 w-4" />
            Post a doubt
          </Button>
        </div>
      </div>

      {/* Filters toolbar */}
      <Card>
        <CardContent className="space-y-3 p-4">
          <div className="flex flex-col gap-3 md:flex-row md:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search doubts by keyword or subject..."
                className="pl-9"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                aria-label="Filter by status"
                className="h-10 rounded-xl border border-input bg-background px-3 text-xs"
              >
                <option value="all">All statuses</option>
                <option value="open">Open</option>
                <option value="answered">Answered</option>
                <option value="resolved">Resolved</option>
                <option value="expired">Expired</option>
                <option value="cancelled">Cancelled</option>
              </select>

              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as "newest" | "bounty")}
                aria-label="Sort doubts"
                className="h-10 rounded-xl border border-input bg-background px-3 text-xs"
              >
                <option value="bounty">Highest bounty</option>
                <option value="newest">Newest first</option>
              </select>

              <Button
                type="button"
                size="sm"
                variant={onlyMine ? "primary" : "outline"}
                onClick={() => setOnlyMine((v) => !v)}
              >
                My doubts
              </Button>

              <Button
                type="button"
                size="sm"
                variant={filterCatId || showCatFilter ? "primary" : "outline"}
                onClick={() => setShowCatFilter((v) => !v)}
              >
                <Filter className="h-3.5 w-3.5" />
                {filterCatSummary ? filterCatSummary.name.slice(0, 22) : "Topic filter"}
              </Button>
            </div>
          </div>

          {showCatFilter && (
            <div className="border-t border-border/60 pt-3">
              <CategoryTreePicker
                mode="single"
                compact
                selectableTypes="any"
                initialRoots={rootCategories}
                selectedIds={filterCatId ? [filterCatId] : []}
                selectedSummaries={filterCatSummary ? [filterCatSummary] : []}
                placeholder="Filter by VTU code, subject, or topic..."
                onChange={(ids, summaries) => {
                  setFilterCatId(ids[0] ?? "");
                  setFilterCatSummary(summaries[0] ?? null);
                }}
              />
            </div>
          )}
        </CardContent>
      </Card>

      {/* Doubts list */}
      {filtered.length === 0 ? (
        <EmptyState
          icon={<HelpCircle className="h-6 w-6" />}
          title="No doubts match your filters"
          description="Post the first doubt in this subject with a credit bounty or clear your filters."
          action={
            <Button type="button" onClick={() => setPostOpen(true)}>
              <Plus className="h-4 w-4" />
              Post a doubt
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {filtered.map((d) => (
            <Link
              key={d.id}
              href={`/doubts/${d.id}`}
              className="group block rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
            >
              <Card className="h-full transition-transform duration-200 ease-out group-hover:-translate-y-0.5">
                <CardContent className="flex h-full flex-col justify-between gap-3 p-5">
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Badge tone={STATUS_TONE[d.status]} className="capitalize">
                        {d.status}
                      </Badge>
                      <Badge tone="brand" className="font-semibold">
                        <Coins className="h-3 w-3" />
                        {d.bounty} credits
                      </Badge>
                    </div>
                    <h2 className="line-clamp-2 text-base font-semibold text-foreground group-hover:text-indigo-400 transition-colors">
                      {d.title}
                    </h2>
                    <p className="line-clamp-2 text-xs text-muted-foreground">
                      {d.body}
                    </p>
                  </div>

                  <div className="space-y-2 border-t border-border/50 pt-3">
                    <p className="truncate text-[11px] font-medium text-indigo-400">
                      {d.category_name}
                    </p>
                    <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                      <span>By {d.asker_name} · {timeAgo(d.created_at)}</span>
                      <span className="inline-flex items-center gap-3">
                        <span className="inline-flex items-center gap-1">
                          <MessageSquare className="h-3 w-3" />
                          {d.answers_count}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3" />
                          {new Date(d.expires_at) > new Date()
                            ? `Expires ${new Date(d.expires_at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}`
                            : "Ended"}
                        </span>
                      </span>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      )}

      {/* Post Doubt Dialog */}
      <Dialog open={postOpen} onOpenChange={setPostOpen}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogTitle>Post a Doubt Bounty</DialogTitle>
          <DialogDescription>
            Your bounty is safely held in escrow for {bountyExpiryDays} days. Full refund if no answers arrive.
          </DialogDescription>

          <form onSubmit={handlePostDoubt} className="mt-4 space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="d-title">Question title</Label>
              <Input
                id="d-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. How to prove Master Theorem Case 2 with log factors?"
                maxLength={180}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="d-body">Details &amp; what you already tried</Label>
              <Textarea
                id="d-body"
                rows={4}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder="Share steps, equations, or errors so contributors can give a clear solution..."
                maxLength={4000}
              />
            </div>

            <div className="space-y-1.5">
              <Label>Subject / Module / Topic</Label>
              <CategoryTreePicker
                mode="single"
                compact
                selectableTypes={["subject", "module", "topic"]}
                initialRoots={rootCategories}
                selectedIds={postCatId ? [postCatId] : []}
                selectedSummaries={postCatSummary ? [postCatSummary] : []}
                placeholder="Search VTU subject code (e.g. BCS401) or browse..."
                onChange={(ids, summaries) => {
                  setPostCatId(ids[0] ?? "");
                  setPostCatSummary(summaries[0] ?? null);
                }}
              />
            </div>

            <div className="space-y-2 rounded-xl border border-border/70 bg-muted/20 p-3.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold">Bounty amount</span>
                <span className="font-bold text-indigo-400">{bounty} credits</span>
              </div>
              <Slider
                min={bountyMin}
                max={bountyMax}
                step={5}
                value={[bounty]}
                onValueChange={([v]) => setBounty(v ?? bountyMin)}
              />
              <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                <span>Current balance: {balance}</span>
                <span className={cn(balanceAfter < 0 ? "text-rose-400 font-semibold" : "text-emerald-400")}>
                  After escrow: {balanceAfter} credits
                </span>
              </div>
              {balanceAfter < 0 && (
                <div className="pt-1">
                  <Button type="button" size="sm" variant="outline" asChild>
                    <Link href="/wallet">Buy credits in Wallet</Link>
                  </Button>
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setPostOpen(false)}
                disabled={submitting}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                loading={submitting}
                disabled={balanceAfter < 0}
              >
                Escrow {bounty} credits &amp; Post
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </PageMotion>
  );
}
