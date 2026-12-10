import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { ChatConversation, ChatMessage } from "@/lib/types";
import { AssistantPageView } from "@/components/assistant/assistant-page-view";

export const metadata = { title: "Study assistant" };

export default async function AssistantPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: conversations } = await supabase
    .from("chat_conversations")
    .select("*")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(30);

  const list = (conversations ?? []) as ChatConversation[];
  const firstId = list[0]?.id;

  let initialMessages: ChatMessage[] = [];
  if (firstId) {
    const { data: msgs } = await supabase
      .from("chat_messages")
      .select("*")
      .eq("conversation_id", firstId)
      .order("created_at", { ascending: true });
    initialMessages = (msgs ?? []) as ChatMessage[];
  }

  return (
    <AssistantPageView
      initialConversations={list}
      initialActiveId={firstId}
      initialMessages={initialMessages}
    />
  );
}
