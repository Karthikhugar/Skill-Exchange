"use client";

import * as React from "react";
import { MessageSquare, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import type { ChatConversation, ChatMessage } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/input";
import { PageMotion } from "@/components/shared/motion";
import { AssistantChat } from "./assistant-chat";

export function AssistantPageView({
  initialConversations,
  initialActiveId,
  initialMessages,
}: {
  initialConversations: ChatConversation[];
  initialActiveId?: string;
  initialMessages: ChatMessage[];
}) {
  const [conversations, setConversations] =
    React.useState<ChatConversation[]>(initialConversations);
  const [activeId, setActiveId] = React.useState<string | undefined>(
    initialActiveId
  );
  const [messages, setMessages] =
    React.useState<ChatMessage[]>(initialMessages);
  const [loadingMsgs, setLoadingMsgs] = React.useState(false);

  const loadConversation = async (id: string) => {
    setActiveId(id);
    setLoadingMsgs(true);
    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from("chat_messages")
        .select("*")
        .eq("conversation_id", id)
        .order("created_at", { ascending: true });
      if (error) throw error;
      setMessages((data ?? []) as ChatMessage[]);
    } catch {
      toast.error("Could not load conversation messages.");
    } finally {
      setLoadingMsgs(false);
    }
  };

  const handleNewChat = () => {
    setActiveId(undefined);
    setMessages([]);
  };

  const handleDelete = async (id: string) => {
    const prev = conversations;
    const next = conversations.filter((c) => c.id !== id);
    setConversations(next);
    if (activeId === id) {
      setActiveId(undefined);
      setMessages([]);
    }
    try {
      const supabase = createClient();
      const { error } = await supabase
        .from("chat_conversations")
        .delete()
        .eq("id", id);
      if (error) throw error;
      toast.success("Conversation deleted");
    } catch {
      setConversations(prev);
      toast.error("Could not delete conversation.");
    }
  };

  const handleCreated = (id: string, title: string) => {
    setActiveId(id);
    setConversations((prev) => [
      {
        id,
        user_id: "",
        title,
        created_at: new Date().toISOString(),
      },
      ...prev.filter((c) => c.id !== id),
    ]);
  };

  return (
    <PageMotion className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary text-primary-foreground">
            <MessageSquare className="h-5 w-5" />
          </span>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-primary">
              Study assistant
            </p>
            <h1 className="text-xl font-bold tracking-tight sm:text-2xl">
              Study Helper &amp; Recommendations
            </h1>
          </div>
        </div>
        <Button size="sm" onClick={handleNewChat}>
          <Plus className="h-4 w-4" />
          New chat
        </Button>
      </div>

      <div className="grid min-h-[calc(100vh-14rem)] grid-cols-1 gap-4 lg:grid-cols-[270px_1fr]">
        {/* History Sidebar */}
        <Card className="flex flex-col overflow-hidden">
          <CardContent className="flex flex-1 flex-col p-3 space-y-2">
            <p className="px-2 pt-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Recent chats ({conversations.length})
            </p>
            {conversations.length === 0 ? (
              <p className="px-2 py-8 text-center text-xs text-muted-foreground">
                Your conversation history will appear here once you ask a
                question.
              </p>
            ) : (
              <div className="max-h-[480px] space-y-1 overflow-y-auto pr-0.5">
                {conversations.map((c) => {
                  const selected = activeId === c.id;
                  return (
                    <div
                      key={c.id}
                      className={cn(
                        "group flex items-center justify-between gap-1.5 rounded-xl px-2.5 py-2 text-xs transition-colors",
                        selected
                          ? "bg-indigo-500/15 text-indigo-500 dark:text-indigo-300 font-semibold"
                          : "text-foreground/85 hover:bg-secondary/70"
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => loadConversation(c.id)}
                        className="flex min-w-0 flex-1 items-center gap-2 text-left cursor-pointer"
                      >
                        <MessageSquare className="h-3.5 w-3.5 shrink-0 opacity-70" />
                        <span className="truncate">{c.title}</span>
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete ${c.title}`}
                        onClick={() => handleDelete(c.id)}
                        className="rounded-md p-1 text-muted-foreground opacity-70 hover:bg-rose-500/10 hover:text-rose-500 hover:opacity-100 cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Chat Workspace */}
        <Card className="flex flex-col">
          <CardContent className="flex flex-1 flex-col p-4 sm:p-6">
            {loadingMsgs ? (
              <div className="space-y-4 py-6">
                <Skeleton className="h-14 w-3/4 rounded-2xl" />
                <Skeleton className="ml-auto h-12 w-1/2 rounded-2xl" />
                <Skeleton className="h-24 w-4/5 rounded-2xl" />
              </div>
            ) : (
              <AssistantChat
                conversationId={activeId}
                initialMessages={messages}
                onConversationCreated={handleCreated}
              />
            )}
          </CardContent>
        </Card>
      </div>
    </PageMotion>
  );
}
