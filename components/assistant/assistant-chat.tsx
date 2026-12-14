"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertCircle,
  BookOpen,
  Check,
  Clock,
  Copy,
  Info,
  MessageSquare,
  Play,
  RefreshCw,
  Send,
  Square,
  Star,
  User,
  X,
} from "lucide-react";
import { toast } from "sonner";
import type { ChatMessage, VideoRef } from "@/lib/types";
import type { AssistantVideoContext } from "./assistant-context";
import { cn, formatDuration } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { MarkdownView } from "./markdown-view";
import { useT } from "@/components/providers/i18n-provider";

function ChatVideoRefCard({
  video,
  onNavigate,
}: {
  video: VideoRef;
  onNavigate?: () => void;
}) {
  return (
    <Link
      href={`/video/${video.video_id}`}
      onClick={onNavigate}
      className="group flex items-center gap-3 rounded-xl border border-border/80 bg-background/80 p-2.5 transition-all hover:border-indigo-500/50 hover:bg-secondary/40"
    >
      <div className="relative aspect-video w-24 shrink-0 overflow-hidden rounded-lg bg-slate-900">
        {video.thumbnail_url ? (
          <img
            src={video.thumbnail_url}
            alt={video.title}
            className="h-full w-full object-cover transition-transform group-hover:scale-105"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center brand-gradient">
            <Play className="h-4 w-4 text-white" />
          </div>
        )}
        <span className="absolute bottom-1 right-1 rounded bg-slate-950/80 px-1 py-0.5 text-[10px] font-medium text-white">
          {formatDuration(video.duration_sec)}
        </span>
      </div>
      <div className="min-w-0 flex-1">
        <p className="line-clamp-2 text-xs font-semibold text-foreground group-hover:text-indigo-500">
          {video.title}
        </p>
        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
          {video.reason ? (
            <span className="text-indigo-500 dark:text-indigo-400 font-medium">
              {video.reason}
            </span>
          ) : (
            <>
              <span>{video.language}</span>
              {video.avg_rating && video.avg_rating > 0 ? (
                <span className="inline-flex items-center gap-0.5">
                  <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                  {video.avg_rating.toFixed(1)}
                </span>
              ) : null}
            </>
          )}
        </div>
      </div>
    </Link>
  );
}

const EMPTY_MESSAGES: ChatMessage[] = [];

export function AssistantChat({
  conversationId: controlledConvId,
  initialMessages = EMPTY_MESSAGES,
  prefill = "",
  videoContext = null,
  onClearVideoContext,
  onConversationCreated,
  onNavigateVideo,
  compact = false,
}: {
  conversationId?: string;
  initialMessages?: ChatMessage[];
  prefill?: string;
  videoContext?: AssistantVideoContext | null;
  onClearVideoContext?: () => void;
  onConversationCreated?: (id: string, title: string) => void;
  onNavigateVideo?: () => void;
  compact?: boolean;
}) {
  const [convId, setConvId] = React.useState<string | undefined>(
    controlledConvId
  );
  const { t } = useT();
  const quickReplies = React.useMemo(
    () => [
      t("assistant.chipRecommend"),
      t("assistant.chipCredits"),
      t("assistant.chipTest"),
      t("assistant.chipExplain"),
    ],
    [t]
  );
  const [messages, setMessages] =
    React.useState<ChatMessage[]>(initialMessages);
  const [input, setInput] = React.useState(prefill);
  const [streaming, setStreaming] = React.useState(false);
  const [errorText, setErrorText] = React.useState<string | null>(null);
  const [rateLimitReset, setRateLimitReset] = React.useState<string | null>(
    null
  );
  const [remaining, setRemaining] = React.useState<number | null>(null);
  const [copiedId, setCopiedId] = React.useState<string | null>(null);
  const [lastPrompt, setLastPrompt] = React.useState<string>("");

  const abortRef = React.useRef<AbortController | null>(null);
  const bottomRef = React.useRef<HTMLDivElement | null>(null);
  const lastSyncRef = React.useRef<{
    convId: string | undefined;
    initialMessages: ChatMessage[];
  }>({ convId: controlledConvId, initialMessages });

  React.useEffect(() => {
    if (
      lastSyncRef.current.convId === controlledConvId &&
      lastSyncRef.current.initialMessages === initialMessages
    ) {
      return;
    }
    lastSyncRef.current = { convId: controlledConvId, initialMessages };
    setConvId(controlledConvId);
    setMessages(initialMessages);
    setErrorText(null);
  }, [controlledConvId, initialMessages]);

  React.useEffect(() => {
    if (prefill) setInput(prefill);
  }, [prefill]);

  React.useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, streaming]);

  const stopGeneration = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setStreaming(false);
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      toast.success("Copied to clipboard");
      setTimeout(() => setCopiedId(null), 1600);
    } catch {
      toast.error("Copy failed");
    }
  };

  const sendMessage = async (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed || streaming) return;

    setErrorText(null);
    setRateLimitReset(null);
    setLastPrompt(trimmed);
    setInput("");

    const userMsgId = `u-${Date.now()}`;
    const assistantMsgId = `a-${Date.now() + 1}`;
    const nowIso = new Date().toISOString();

    setMessages((prev) => [
      ...prev,
      {
        id: userMsgId,
        conversation_id: convId || "pending",
        role: "user",
        content: trimmed,
        video_refs: [],
        created_at: nowIso,
      },
      {
        id: assistantMsgId,
        conversation_id: convId || "pending",
        role: "assistant",
        content: "",
        video_refs: [],
        created_at: nowIso,
      },
    ]);

    const controller = new AbortController();
    abortRef.current = controller;
    setStreaming(true);

    try {
      const res = await fetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: trimmed,
          conversationId: convId,
          videoContext: videoContext ?? undefined,
        }),
        signal: controller.signal,
      });

      if (res.status === 429) {
        const data = await res.json().catch(() => ({}));
        setRateLimitReset(data.reset_at ?? null);
        setRemaining(0);
        setErrorText(
          data.error || "Rate limit reached (20 messages/hour). Try again soon."
        );
        setMessages((prev) => prev.filter((m) => m.id !== assistantMsgId));
        return;
      }

      if (!res.ok || !res.body) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || `Request failed (${res.status})`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split("\n\n");
        buffer = events.pop() ?? "";

        for (const rawEvent of events) {
          const lines = rawEvent.split("\n");
          let eventType = "message";
          let dataStr = "";
          for (const line of lines) {
            if (line.startsWith("event:")) eventType = line.slice(6).trim();
            if (line.startsWith("data:")) dataStr += line.slice(5).trim();
          }
          if (!dataStr) continue;

          try {
            const payload = JSON.parse(dataStr);
            if (eventType === "meta") {
              if (payload.conversationId && !convId) {
                setConvId(payload.conversationId);
                onConversationCreated?.(
                  payload.conversationId,
                  trimmed.length > 52 ? `${trimmed.slice(0, 52)}…` : trimmed
                );
              }
              if (typeof payload.remaining === "number") {
                setRemaining(payload.remaining);
              }
            } else if (eventType === "delta" && payload.text) {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantMsgId
                    ? { ...m, content: m.content + payload.text }
                    : m
                )
              );
            } else if (eventType === "videos" && Array.isArray(payload.videos)) {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantMsgId
                    ? { ...m, video_refs: payload.videos as VideoRef[] }
                    : m
                )
              );
            }
          } catch {
            // ignore malformed event chunk
          }
        }
      }
    } catch (err) {
      if ((err as Error).name === "AbortError") {
        toast.info("Generation stopped");
      } else {
        const msg =
          err instanceof Error ? err.message : "Assistant request failed.";
        setErrorText(msg);
        setMessages((prev) => prev.filter((m) => m.id !== assistantMsgId));
      }
    } finally {
      abortRef.current = null;
      setStreaming(false);
    }
  };

  return (
    <div className="flex h-full flex-col">
      {/* Active Lesson Context Notice */}
      {videoContext && (
        <div className="mb-3 flex items-start justify-between gap-2 rounded-xl border border-indigo-500/30 bg-indigo-500/10 px-3.5 py-2.5 text-xs">
          <div className="flex items-start gap-2 min-w-0">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-indigo-500" />
            <div className="min-w-0">
              <p className="truncate font-semibold text-foreground">
                Topic context: {videoContext.title}
              </p>
              <p className="text-muted-foreground">
                Answers focus on this academic topic and lesson metadata (not
                the video&apos;s audio track).
              </p>
            </div>
          </div>
          {onClearVideoContext && (
            <button
              type="button"
              onClick={onClearVideoContext}
              aria-label="Clear lesson context"
              className="rounded-md p-1 text-muted-foreground hover:text-foreground cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      )}

      {/* Messages Viewport */}
      <div
        className={cn(
          "flex-1 space-y-4 overflow-y-auto pr-1",
          compact ? "min-h-[260px]" : "min-h-[380px]"
        )}
      >
        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center py-10 text-center">
            <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-primary text-primary-foreground">
              <MessageSquare className="h-6 w-6" />
            </span>
            <h3 className="text-base font-bold text-foreground">
              {t("assistant.title")}
            </h3>
            <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-muted-foreground">
              {t("assistant.subtitle")}
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              {quickReplies.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => sendMessage(q)}
                  className="rounded-full border border-border bg-secondary/40 px-3.5 py-1.5 text-xs font-medium text-foreground transition-colors hover:border-indigo-500/50 hover:bg-indigo-500/10 cursor-pointer"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg, idx) => {
            const isUser = msg.role === "user";
            const isLatestAssistant =
              !isUser && idx === messages.length - 1 && streaming;

            return (
              <div
                key={msg.id}
                className={cn(
                  "flex gap-3",
                  isUser ? "justify-end" : "justify-start"
                )}
              >
                {!isUser && (
                  <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground">
                    <MessageSquare className="h-4 w-4" />
                  </span>
                )}

                <div
                  className={cn(
                    "max-w-[85%] space-y-2.5 rounded-2xl px-4 py-3",
                    isUser
                      ? "brand-gradient text-white"
                      : "border border-border/80 bg-card text-card-foreground"
                  )}
                >
                  {isUser ? (
                    <p className="text-sm whitespace-pre-wrap">{msg.content}</p>
                  ) : msg.content ? (
                    <MarkdownView content={msg.content} />
                  ) : isLatestAssistant ? (
                    <div
                      className="flex items-center gap-1.5 py-1"
                      aria-label="Assistant is typing"
                    >
                      <span className="h-2 w-2 rounded-full bg-indigo-500 animate-bounce" />
                      <span className="h-2 w-2 rounded-full bg-indigo-500 animate-bounce [animation-delay:120ms]" />
                      <span className="h-2 w-2 rounded-full bg-violet-500 animate-bounce [animation-delay:240ms]" />
                    </div>
                  ) : null}

                  {/* Recommended Video Cards inside chat */}
                  {!isUser && msg.video_refs && msg.video_refs.length > 0 && (
                    <div className="space-y-2 border-t border-border/60 pt-2.5">
                      <p className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        <BookOpen className="h-3 w-3 text-primary" />
                        Recommended Lessons
                      </p>
                      <div className="grid grid-cols-1 gap-2">
                        {msg.video_refs.map((v) => (
                          <ChatVideoRefCard
                            key={v.video_id}
                            video={v}
                            onNavigate={onNavigateVideo}
                          />
                        ))}
                      </div>
                    </div>
                  )}

                  {!isUser && msg.content && !isLatestAssistant && (
                    <div className="flex justify-end pt-1">
                      <button
                        type="button"
                        onClick={() => handleCopy(msg.id, msg.content)}
                        aria-label="Copy response"
                        className="inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] text-muted-foreground hover:bg-secondary hover:text-foreground cursor-pointer"
                      >
                        {copiedId === msg.id ? (
                          <>
                            <Check className="h-3 w-3 text-emerald-500" />
                            Copied
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" />
                            Copy
                          </>
                        )}
                      </button>
                    </div>
                  )}
                </div>

                {isUser && (
                  <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-secondary text-foreground">
                    <User className="h-4 w-4" />
                  </span>
                )}
              </div>
            );
          })
        )}

        {/* Error / Rate Limit Banner */}
        {errorText && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-500/30 bg-rose-500/10 p-3.5 text-xs text-rose-600 dark:text-rose-300"
          >
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <p className="font-semibold">{errorText}</p>
                {rateLimitReset && (
                  <p className="mt-0.5 flex items-center gap-1 text-[11px] opacity-85">
                    <Clock className="h-3 w-3" />
                    Resets at{" "}
                    {new Date(rateLimitReset).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </p>
                )}
              </div>
            </div>
            {!rateLimitReset && lastPrompt && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => sendMessage(lastPrompt)}
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Retry
              </Button>
            )}
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {/* Quick Reply Chips when conversation already started */}
      {messages.length > 0 && !streaming && (
        <div className="mt-3 flex gap-1.5 overflow-x-auto pb-1">
          {quickReplies.map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => sendMessage(q)}
              className="shrink-0 rounded-full border border-border/80 bg-secondary/35 px-3 py-1 text-[11px] font-medium text-muted-foreground transition-colors hover:border-indigo-500/40 hover:text-foreground cursor-pointer"
            >
              {q}
            </button>
          ))}
        </div>
      )}

      {/* Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendMessage(input);
        }}
        className="mt-3 flex items-end gap-2 border-t border-border/70 pt-3"
      >
        <div className="relative flex-1">
          <textarea
            rows={1}
            maxLength={1500}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                sendMessage(input);
              }
            }}
            placeholder={t("assistant.placeholder")}
            aria-label="Message study assistant"
            className="max-h-32 min-h-[44px] w-full resize-none rounded-xl border border-input bg-background px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus-visible:border-indigo-500"
          />
        </div>

        {streaming ? (
          <Button
            type="button"
            variant="danger"
            size="icon"
            onClick={stopGeneration}
            aria-label="Stop generating"
            className="h-11 w-11 shrink-0"
          >
            <Square className="h-4 w-4 fill-current" />
          </Button>
        ) : (
          <Button
            type="submit"
            size="icon"
            disabled={!input.trim()}
            aria-label="Send message"
            className="h-11 w-11 shrink-0"
          >
            <Send className="h-4 w-4" />
          </Button>
        )}
      </form>

      <div className="mt-1.5 flex items-center justify-between text-[10px] text-muted-foreground">
        <span>Read-only study assistant · Verify exam details carefully</span>
        {remaining !== null && (
          <Badge tone="outline" className="text-[10px] px-1.5 py-0">
            {remaining}/20 left this hour
          </Badge>
        )}
      </div>
    </div>
  );
}
