import { extractTextFromContent, type ConversationMessage } from "@/lib/conversation";
import { SUMMARY_PROMPT_LENGTH } from "@/lib/defaults";
import type { ConversationSummary, SearchHit } from "@/lib/search/types";

// A hit as the results list shows it: the messages, most of a response's bytes, give way to the
// two things the list reads from them. GET /api/search/<id> returns the conversation itself.
export function summarizeHit(hit: SearchHit): SearchHit {
  const { messages, ...source } = hit._source ?? {};
  const userMessages = ((messages as ConversationMessage[] | undefined) ?? []).filter(({ role }) => role === "user");
  const summary: ConversationSummary = {
    first_user_prompt: userMessages[0]
      ? extractTextFromContent(userMessages[0].content).slice(0, SUMMARY_PROMPT_LENGTH)
      : "",
    user_message_count: userMessages.length,
  };
  return { _id: hit._id, _source: { ...source, summary }, ...(hit.highlight ? { highlight: hit.highlight } : {}) };
}
