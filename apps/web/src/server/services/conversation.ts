import "server-only";

import type { AiConversation, AiMessage, Json } from "@/lib/db/types";
import { fromDbError, ServiceError } from "@/lib/errors";
import type { Db } from "@/lib/supabase/server";
import { ConversationTitle, Id, MessageContent, NewConversationInput, parse } from "@/lib/validation";

/**
 * AI conversation persistence.
 * - Users create/rename/delete their conversations and add their own 'user' turns (RLS).
 * - Assistant/tool turns are written by the server (admin client) after generation, so a user
 *   cannot forge model output in their history. Composite FKs guarantee the conversation
 *   belongs to the same user the message is attributed to.
 */

export async function createConversation(db: Db, input: unknown): Promise<AiConversation> {
  const p = parse(NewConversationInput, input ?? {});
  const { data, error } = await db
    .from("ai_conversations")
    .insert({ title: p.title, conversation_type: p.conversationType, birth_profile_id: p.birthProfileId ?? null })
    .select("*")
    .single();
  if (error) throw fromDbError(error, "conversation");
  return data;
}

export async function listConversations(db: Db, limit = 50): Promise<AiConversation[]> {
  const { data, error } = await db
    .from("ai_conversations")
    .select("*")
    .order("updated_at", { ascending: false })
    .limit(Math.min(Math.max(limit, 1), 200));
  if (error) throw fromDbError(error, "conversations");
  return data;
}

export async function getConversation(
  db: Db,
  conversationId: string,
): Promise<{ conversation: AiConversation; messages: AiMessage[] }> {
  const id = parse(Id, conversationId);
  const conv = await db.from("ai_conversations").select("*").eq("id", id).maybeSingle();
  if (conv.error) throw fromDbError(conv.error, "conversation");
  if (!conv.data) throw new ServiceError("not_found", "conversation not found");
  const msgs = await db.from("ai_messages").select("*").eq("conversation_id", id).order("created_at", { ascending: true });
  if (msgs.error) throw fromDbError(msgs.error, "messages");
  return { conversation: conv.data, messages: msgs.data };
}

export async function renameConversation(db: Db, conversationId: string, title: unknown): Promise<AiConversation> {
  const id = parse(Id, conversationId);
  const t = parse(ConversationTitle, title);
  const { data, error } = await db.from("ai_conversations").update({ title: t }).eq("id", id).select("*").maybeSingle();
  if (error) throw fromDbError(error, "conversation");
  if (!data) throw new ServiceError("not_found", "conversation not found");
  return data;
}

export async function deleteConversation(db: Db, conversationId: string): Promise<void> {
  const id = parse(Id, conversationId);
  const { data, error } = await db.from("ai_conversations").delete().eq("id", id).select("id");
  if (error) throw fromDbError(error, "conversation");
  if (!data.length) throw new ServiceError("not_found", "conversation not found");
}

/** The signed-in user's own turn (user-scoped client; RLS only permits role 'user'). */
export async function addUserMessage(db: Db, conversationId: string, content: unknown): Promise<AiMessage> {
  const id = parse(Id, conversationId);
  const text = parse(MessageContent, content);
  const { data, error } = await db
    .from("ai_messages")
    .insert({ conversation_id: id, role: "user", content: text })
    .select("*")
    .single();
  if (error) throw fromDbError(error, "message");
  return data;
}

/**
 * Server-generated turn. `userId` MUST come from the verified session; the composite FK
 * rejects it unless the conversation belongs to that user.
 */
export async function addAssistantMessage(
  adminDb: Db,
  userId: string,
  conversationId: string,
  content: unknown,
  metadata: { [key: string]: Json } = {},
  role: "assistant" | "tool" | "system" = "assistant",
): Promise<AiMessage> {
  const uid = parse(Id, userId);
  const id = parse(Id, conversationId);
  const text = parse(MessageContent, content);
  const { data, error } = await adminDb
    .from("ai_messages")
    .insert({ conversation_id: id, user_id: uid, role, content: text, metadata })
    .select("*")
    .single();
  if (error) throw fromDbError(error, "message");
  return data;
}
