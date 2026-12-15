"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  Ban,
  Check,
  CheckCheck,
  Clock,
  Flag,
  Lock,
  MessageCircle,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import type { UserRole } from "@/lib/types";
import { cn, getInitials, timeAgo } from "@/lib/utils";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input, Textarea } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { PageMotion } from "@/components/shared/motion";
import { EmptyState } from "@/components/shared/data-states";

interface ThreadItem {
  id: string;
  learner_id: string;
  contributor_id: string;
  other_id: string;
  other_name: string;
  other_role: string;
  updated_at: string;
}

interface PassItem {
  id: string;
  thread_id: string;
  starts_at: string;
  expires_at: string;
  status: "pending_reply" | "active" | "expired" | "refunded";
  created_at: string;
}

interface MessageItem {
  id: string;
  thread_id: string;
  sender_id: string;
  body: string;
  read_at: string | null;
  created_at: string;
  optimistic?: boolean;
  failed?: boolean;
}

interface BlockItem {
  blocker_id: string;
  blocked_id: string;
}

const URL_SPLIT_RE = /(https?:\/\/[^\s]+)/g;

function SafeMessageBody({ text }: { text: string }) {
  const parts = text.split(URL_SPLIT_RE);
  return (
    <span className="whitespace-pre-wrap break-words">
      {parts.map((part, idx) =>
        /^https?:\/\//i.test(part) ? (
          <a
            key={idx}
            href={part}
            target="_blank"
            rel="noopener noreferrer"
            className="underline decoration-indigo-400/70 underline-offset-2 hover:text-indigo-300"
          >
            {part}
          </a>
        ) : (
          <React.Fragment key={idx}>{part}</React.Fragment>
        )
      )}
    </span>
  );
}

export function MessagesView({
  userId,
  userRole,
  initialAcceptingChats,
  initialBalance,
  chatRules,
  initialThreads,
  initialPasses,
  initialMessages,
  initialBlocks,
  contributors,
}: {
  userId: string;
  userRole: UserRole;
  initialAcceptingChats: boolean;
  initialBalance: number;
  chatRules: {
    cost: number;
    days: number;
    replyDeadlineHours: number;
    payoutPct: number;
  };
  initialThreads: ThreadItem[];
  initialPasses: PassItem[];
  initialMessages: MessageItem[];
  initialBlocks: BlockItem[];
  contributors: { id: string; full_name: string; role: string }[];
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const paramThread = searchParams.get("thread") || "";

  const [threads, setThreads] = React.useState(initialThreads);
  const [passes, setPasses] = React.useState(initialPasses);
  const [messages, setMessages] = React.useState(initialMessages);
  const [blocks, setBlocks] = React.useState(initialBlocks);
  const [balance, setBalance] = React.useState(initialBalance);
  const [acceptingChats, setAcceptingChats] = React.useState(initialAcceptingChats);
  const [selectedThreadId, setSelectedThreadId] = React.useState<string>(
    paramThread || initialThreads[0]?.id || ""
  );
  const [mobileShowThread, setMobileShowThread] = React.useState(Boolean(paramThread));

  const [draft, setDraft] = React.useState("");
  const [sending, setSending] = React.useState(false);
  const [otherTyping, setOtherTyping] = React.useState(false);

  // Unlock / New Chat modal
  const [newChatOpen, setNewChatOpen] = React.useState(false);
  const [unlockTargetId, setUnlockTargetId] = React.useState(contributors[0]?.id ?? "");
  const [unlockBusy, setUnlockBusy] = React.useState(false);

  // Report modal
  const [reportOpen, setReportOpen] = React.useState(false);
  const [reportReason, setReportReason] = React.useState("");
  const [reportBusy, setReportBusy] = React.useState(false);

  const messagesEndRef = React.useRef<HTMLDivElement | null>(null);
  const typingTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const broadcastRef = React.useRef<ReturnType<ReturnType<typeof createClient>["channel"]> | null>(null);

  const activeThread =
    threads.find((t) => t.id === selectedThreadId) ?? null;

  const activePass = React.useMemo(() => {
    if (!activeThread) return null;
    return (
      passes
        .filter((p) => p.thread_id === activeThread.id)
        .sort(
          (a, b) =>
            new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
        )[0] ?? null
    );
  }, [passes, activeThread]);

  const threadMessages = React.useMemo(
    () =>
      messages.filter((m) => m.thread_id === selectedThreadId),
    [messages, selectedThreadId]
  );

  const isPassActive =
    Boolean(activePass) &&
    (activePass!.status === "active" || activePass!.status === "pending_reply") &&
    new Date(activePass!.expires_at).getTime() > Date.now();

  const daysLeft = activePass
    ? Math.max(
        0,
        Math.ceil(
          (new Date(activePass.expires_at).getTime() - Date.now()) /
            (1000 * 60 * 60 * 24)
        )
      )
    : 0;

  const isBlockedByMe = Boolean(
    activeThread &&
      blocks.some(
        (b) => b.blocker_id === userId && b.blocked_id === activeThread.other_id
      )
  );
  const isBlockedByOther = Boolean(
    activeThread &&
      blocks.some(
        (b) => b.blocker_id === activeThread.other_id && b.blocked_id === userId
      )
  );
  const isBlocked = isBlockedByMe || isBlockedByOther;

  // Scroll to bottom when thread messages change
  React.useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [threadMessages.length, selectedThreadId]);

  // Mark messages read when viewing a thread
  React.useEffect(() => {
    if (!selectedThreadId) return;
    const hasUnread = messages.some(
      (m) =>
        m.thread_id === selectedThreadId &&
        m.sender_id !== userId &&
        !m.read_at
    );
    if (!hasUnread) return;
    const supabase = createClient();
    void supabase.rpc("mark_dm_read", { p_thread_id: selectedThreadId });
    const nowIso = new Date().toISOString();
    setMessages((prev) =>
      prev.map((m) =>
        m.thread_id === selectedThreadId && m.sender_id !== userId && !m.read_at
          ? { ...m, read_at: nowIso }
          : m
      )
    );
  }, [selectedThreadId, messages, userId]);

  // Realtime subscription for messages, pass updates, and typing indicator
  React.useEffect(() => {
    const supabase = createClient();
    const pgChannel = supabase
      .channel(`dm_user_${userId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "dm_messages" },
        (payload) => {
          const msg = payload.new as MessageItem;
          setMessages((prev) => {
            if (prev.some((m) => m.id === msg.id)) return prev;
            // Drop matching optimistic temp row if same sender+body
            const filtered = prev.filter(
              (m) => !(m.optimistic && m.sender_id === msg.sender_id && m.body === msg.body)
            );
            return [...filtered, msg];
          });
        }
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "dm_messages" },
        (payload) => {
          const updated = payload.new as MessageItem;
          setMessages((prev) =>
            prev.map((m) => (m.id === updated.id ? updated : m))
          );
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "dm_passes" },
        (payload) => {
          const p = payload.new as PassItem;
          if (!p?.id) return;
          setPasses((prev) => {
            const exists = prev.some((x) => x.id === p.id);
            return exists
              ? prev.map((x) => (x.id === p.id ? p : x))
              : [p, ...prev];
          });
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(pgChannel);
    };
  }, [userId]);

  // Thread-scoped typing broadcast channel
  React.useEffect(() => {
    if (!selectedThreadId) return;
    const supabase = createClient();
    const ch = supabase.channel(`typing:${selectedThreadId}`);
    ch.on("broadcast", { event: "typing" }, (payload) => {
      if (payload.payload?.userId && payload.payload.userId !== userId) {
        setOtherTyping(true);
        if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
        typingTimerRef.current = setTimeout(() => setOtherTyping(false), 2500);
      }
    }).subscribe();
    broadcastRef.current = ch;

    return () => {
      broadcastRef.current = null;
      void supabase.removeChannel(ch);
    };
  }, [selectedThreadId, userId]);

  const emitTyping = () => {
    void broadcastRef.current?.send({
      type: "broadcast",
      event: "typing",
      payload: { userId },
    });
  };

  const sendMessageBody = async (text: string, retryTempId?: string) => {
    if (!selectedThreadId || !text.trim()) return;
    const clean = text.trim();
    const tempId = retryTempId ?? `temp-${Date.now()}`;

    if (retryTempId) {
      setMessages((prev) =>
        prev.map((m) => (m.id === retryTempId ? { ...m, failed: false } : m))
      );
    } else {
      setMessages((prev) => [
        ...prev,
        {
          id: tempId,
          thread_id: selectedThreadId,
          sender_id: userId,
          body: clean,
          read_at: null,
          created_at: new Date().toISOString(),
          optimistic: true,
        },
      ]);
      setDraft("");
    }

    setSending(true);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("send_dm_message", {
        p_thread_id: selectedThreadId,
        p_body: clean,
      });
      if (error) throw error;
      if (data?.pass_activated) {
        toast.success(
          `Chat pass activated! ${chatRules.payoutPct}% payout released to your wallet.`
        );
      }
      setMessages((prev) =>
        prev.map((m) =>
          m.id === tempId
            ? { ...m, id: data?.message_id ?? m.id, optimistic: false, failed: false }
            : m
        )
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Message failed to send.");
      setMessages((prev) =>
        prev.map((m) => (m.id === tempId ? { ...m, failed: true } : m))
      );
    } finally {
      setSending(false);
    }
  };

  const handleUnlockChat = async (contributorId: string) => {
    setUnlockBusy(true);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("unlock_chat", {
        p_contributor_id: contributorId,
      });
      if (error) throw error;
      setBalance((b) => Math.max(0, b - chatRules.cost));
      toast.success(`30-day chat pass unlocked! (${chatRules.cost} credits in escrow)`);
      setNewChatOpen(false);
      if (data?.thread_id) {
        router.push(`/messages?thread=${data.thread_id}`);
      }
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not unlock chat.");
    } finally {
      setUnlockBusy(false);
    }
  };

  const handleToggleAccepting = async () => {
    const next = !acceptingChats;
    setAcceptingChats(next);
    const supabase = createClient();
    const { error } = await supabase.rpc("toggle_accepting_chats", {
      p_accepting: next,
    });
    if (error) {
      setAcceptingChats(!next);
      toast.error(error.message);
    } else {
      toast.success(
        next ? "You are now accepting new learner chats." : "Paused new learner chats."
      );
    }
  };

  const handleToggleBlock = async () => {
    if (!activeThread) return;
    const nextBlock = !isBlockedByMe;
    const supabase = createClient();
    const { error } = await supabase.rpc("block_dm_user", {
      p_other_user_id: activeThread.other_id,
      p_block: nextBlock,
    });
    if (error) {
      toast.error(error.message);
      return;
    }
    if (nextBlock) {
      setBlocks((prev) => [
        ...prev,
        { blocker_id: userId, blocked_id: activeThread.other_id },
      ]);
      toast.success("User blocked.");
    } else {
      setBlocks((prev) =>
        prev.filter(
          (b) => !(b.blocker_id === userId && b.blocked_id === activeThread.other_id)
        )
      );
      toast.success("User unblocked.");
    }
  };

  const handleReportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeThread || reportReason.trim().length < 5) {
      toast.error("Provide a reason (at least 5 characters).");
      return;
    }
    setReportBusy(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("report_dm_thread", {
        p_thread_id: activeThread.id,
        p_reason: reportReason.trim(),
      });
      if (error) throw error;
      toast.success("Conversation reported (last 20 messages attached for admin review).");
      setReportOpen(false);
      setReportReason("");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Report failed.");
    } finally {
      setReportBusy(false);
    }
  };

  return (
    <PageMotion className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-indigo-400">
            Direct Mentor Messaging
          </p>
          <h1 className="text-2xl font-bold tracking-tight">Messages</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="outline" className="px-3 py-1.5 text-xs">
            <Wallet className="h-3.5 w-3.5 text-indigo-400" />
            Balance: {balance} cr
          </Badge>
          {userRole === "learner" ? (
            <Button type="button" size="sm" onClick={() => setNewChatOpen(true)}>
              <Plus className="h-4 w-4" />
              Chat with contributor ({chatRules.cost} cr)
            </Button>
          ) : (
            <Button
              type="button"
              size="sm"
              variant={acceptingChats ? "outline" : "danger"}
              onClick={() => void handleToggleAccepting()}
            >
              {acceptingChats ? "Accepting chats: ON" : "Accepting chats: OFF"}
            </Button>
          )}
        </div>
      </div>

      {/* Privacy notice */}
      <div className="flex items-center gap-2 rounded-xl border border-border/70 bg-muted/20 px-3.5 py-2 text-xs text-muted-foreground">
        <ShieldCheck className="h-4 w-4 shrink-0 text-indigo-400" />
        <span>
          Private learner–contributor messaging. Admins cannot read private chats unless a participant submits a safety report.
        </span>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-[300px_1fr]">
        {/* Inbox Sidebar */}
        <Card className={cn("overflow-hidden", mobileShowThread && "hidden md:block")}>
          <CardContent className="p-0 divide-y divide-border/50 max-h-[600px] overflow-y-auto">
            {threads.length === 0 ? (
              <div className="p-6 text-center text-xs text-muted-foreground">
                No conversations yet.
                {userRole === "learner" && (
                  <div className="mt-3">
                    <Button size="sm" onClick={() => setNewChatOpen(true)}>
                      Start a mentor chat
                    </Button>
                  </div>
                )}
              </div>
            ) : (
              threads.map((th) => {
                const unread = messages.filter(
                  (m) => m.thread_id === th.id && m.sender_id !== userId && !m.read_at
                ).length;
                const latest = messages
                  .filter((m) => m.thread_id === th.id)
                  .slice(-1)[0];
                const selected = th.id === selectedThreadId;
                return (
                  <button
                    key={th.id}
                    type="button"
                    onClick={() => {
                      setSelectedThreadId(th.id);
                      setMobileShowThread(true);
                    }}
                    className={cn(
                      "flex w-full items-start gap-3 p-3.5 text-left transition-colors cursor-pointer",
                      selected ? "bg-indigo-500/12" : "hover:bg-accent/50"
                    )}
                  >
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary text-xs font-bold text-primary-foreground">
                      {getInitials(th.other_name)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-sm font-semibold">
                          {th.other_name}
                        </span>
                        {unread > 0 && (
                          <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-indigo-500 px-1.5 text-[10px] font-bold text-white">
                            {unread}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 truncate text-xs text-muted-foreground">
                        {latest ? latest.body : "No messages yet"}
                      </p>
                    </div>
                  </button>
                );
              })
            )}
          </CardContent>
        </Card>

        {/* Active Thread View */}
        <Card
          className={cn(
            "flex h-[600px] flex-col overflow-hidden",
            !mobileShowThread && "hidden md:flex"
          )}
        >
          {!activeThread ? (
            <div className="flex flex-1 items-center justify-center p-6">
              <EmptyState
                icon={<MessageCircle className="h-6 w-6" />}
                title="Select a conversation"
                description="Choose a thread from the inbox or unlock a 30-day mentor chat pass."
              />
            </div>
          ) : (
            <>
              {/* Thread header */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 px-4 py-3">
                <div className="flex items-center gap-2.5">
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="md:hidden"
                    onClick={() => setMobileShowThread(false)}
                    aria-label="Back to inbox"
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </Button>
                  <div>
                    <p className="text-sm font-semibold">{activeThread.other_name}</p>
                    <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                      {activePass ? (
                        <Badge
                          tone={isPassActive ? "success" : "warning"}
                          className="text-[10px]"
                        >
                          <Clock className="h-3 w-3" />
                          {activePass.status === "pending_reply"
                            ? `Awaiting mentor reply · ${daysLeft}d pass`
                            : isPassActive
                              ? `Active pass · ${daysLeft}d left`
                              : `Pass ${activePass.status} (read-only)`}
                        </Badge>
                      ) : (
                        <span>No active pass</span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => void handleToggleBlock()}
                  >
                    <Ban className="h-3.5 w-3.5" />
                    {isBlockedByMe ? "Unblock" : "Block"}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => setReportOpen(true)}
                  >
                    <Flag className="h-3.5 w-3.5" />
                    Report
                  </Button>
                </div>
              </div>

              {/* Messages scroll area */}
              <div className="flex-1 overflow-y-auto space-y-3 p-4">
                {threadMessages.length === 0 ? (
                  <p className="py-10 text-center text-xs text-muted-foreground">
                    Say hello! First contributor reply activates the 30-day pass (auto-refunded if unreplied within {chatRules.replyDeadlineHours}h).
                  </p>
                ) : (
                  threadMessages.map((m) => {
                    const mine = m.sender_id === userId;
                    return (
                      <div
                        key={m.id}
                        className={cn(
                          "flex flex-col max-w-[82%]",
                          mine ? "ml-auto items-end" : "mr-auto items-start"
                        )}
                      >
                        <div
                          className={cn(
                            "rounded-2xl px-3.5 py-2 text-sm",
                            mine
                              ? "bg-indigo-600 text-white"
                              : "border border-border/70 bg-muted/40 text-foreground",
                            m.failed && "border border-rose-500 opacity-80"
                          )}
                        >
                          <SafeMessageBody text={m.body} />
                        </div>
                        <div className="mt-1 flex items-center gap-1.5 text-[10px] text-muted-foreground">
                          <span>{timeAgo(m.created_at)}</span>
                          {mine &&
                            (m.failed ? (
                              <button
                                type="button"
                                onClick={() => void sendMessageBody(m.body, m.id)}
                                className="text-rose-400 underline cursor-pointer"
                              >
                                Retry
                              </button>
                            ) : m.read_at ? (
                              <CheckCheck className="h-3 w-3 text-indigo-400" />
                            ) : (
                              <Check className="h-3 w-3" />
                            ))}
                        </div>
                      </div>
                    );
                  })
                )}
                {otherTyping && (
                  <p className="text-xs italic text-muted-foreground">
                    {activeThread.other_name} is typing...
                  </p>
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Composer OR Expired/Blocked Banner */}
              <div className="border-t border-border/70 p-3">
                {isBlocked ? (
                  <div className="flex items-center justify-center gap-2 py-2 text-xs text-rose-400">
                    <Ban className="h-4 w-4" />
                    Messaging is disabled because one participant has blocked the other.
                  </div>
                ) : !isPassActive ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs">
                    <span className="flex items-center gap-2 text-amber-200">
                      <Lock className="h-4 w-4 shrink-0" />
                      This chat pass has ended. History is preserved read-only.
                    </span>
                    {activeThread.learner_id === userId && (
                      <Button
                        type="button"
                        size="sm"
                        loading={unlockBusy}
                        onClick={() =>
                          void handleUnlockChat(activeThread.contributor_id)
                        }
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        Renew pass ({chatRules.cost} cr / {chatRules.days}d)
                      </Button>
                    )}
                  </div>
                ) : (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void sendMessageBody(draft);
                    }}
                    className="flex items-center gap-2"
                  >
                    <Input
                      value={draft}
                      onChange={(e) => {
                        setDraft(e.target.value);
                        emitTyping();
                      }}
                      placeholder="Write a message..."
                      maxLength={2000}
                      aria-label="Message input"
                    />
                    <Button
                      type="submit"
                      size="icon"
                      disabled={sending || !draft.trim()}
                      aria-label="Send message"
                    >
                      <Send className="h-4 w-4" />
                    </Button>
                  </form>
                )}
              </div>
            </>
          )}
        </Card>
      </div>

      {/* Start New Chat Dialog */}
      <Dialog open={newChatOpen} onOpenChange={setNewChatOpen}>
        <DialogContent>
          <DialogTitle>Unlock Contributor Chat Pass</DialogTitle>
          <DialogDescription>
            {chatRules.cost} credits for {chatRules.days} days (manual renewal only). Full refund if contributor does not reply within {chatRules.replyDeadlineHours} hours.
          </DialogDescription>
          <div className="mt-4 space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="chat-contrib" className="text-xs font-medium">
                Select verified contributor
              </label>
              <select
                id="chat-contrib"
                value={unlockTargetId}
                onChange={(e) => setUnlockTargetId(e.target.value)}
                className="h-11 w-full rounded-xl border border-input bg-background px-3 text-sm"
              >
                {contributors.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.full_name}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>Balance after escrow:</span>
              <span
                className={cn(
                  "font-semibold",
                  balance - chatRules.cost < 0 ? "text-rose-400" : "text-emerald-400"
                )}
              >
                {balance - chatRules.cost} credits
              </span>
            </div>
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setNewChatOpen(false)}
              >
                Cancel
              </Button>
              {balance < chatRules.cost ? (
                <Button asChild>
                  <Link href="/wallet">Buy credits</Link>
                </Button>
              ) : (
                <Button
                  type="button"
                  loading={unlockBusy}
                  disabled={!unlockTargetId}
                  onClick={() => void handleUnlockChat(unlockTargetId)}
                >
                  Unlock for {chatRules.cost} credits
                </Button>
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Report Dialog */}
      <Dialog open={reportOpen} onOpenChange={setReportOpen}>
        <DialogContent>
          <DialogTitle>Report Conversation</DialogTitle>
          <DialogDescription>
            The last 20 messages will be attached as evidence for admin moderation.
          </DialogDescription>
          <form onSubmit={handleReportSubmit} className="mt-4 space-y-4">
            <Textarea
              rows={3}
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              placeholder="Describe the safety or policy issue..."
            />
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setReportOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" loading={reportBusy}>
                Submit report
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </PageMotion>
  );
}
