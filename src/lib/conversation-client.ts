import type { Message } from "@/components/search/conversation-card";

interface ConversationHit {
  _source?: { messages?: Message[] };
  inner_hits?: {
    messages?: { hits: { hits: { _nested?: { offset?: number }; highlight?: { content?: string[] } }[] } };
  };
}

// A conversation's messages, those the query matches with their highlighted text
export async function fetchConversationMessages(id: string, query = ""): Promise<Message[]> {
  const response = await fetch(`/api/search/${encodeURIComponent(id)}?${new URLSearchParams({ q: query })}`);
  // The session ended: back to the login page, as a search does
  if (response.status === 401) window.location.replace("/login");
  if (!response.ok) throw new Error(`Failed to load the conversation (${response.status})`);
  const hit: ConversationHit = await response.json();

  const highlights = new Map<number, string>();
  for (const { _nested, highlight } of hit.inner_hits?.messages?.hits.hits ?? []) {
    const highlighted = highlight?.content?.[0];
    if (_nested?.offset !== undefined && highlighted) highlights.set(_nested.offset, highlighted);
  }
  return (hit._source?.messages ?? []).map((message, index) => ({
    ...message,
    highlightedContent: highlights.get(index),
  }));
}
