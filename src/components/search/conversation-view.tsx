"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { ConversationCard, type ConversationCardProps, type Message } from "@/components/search/conversation-card";
import { ConversationSkeleton } from "@/components/search/conversation-skeleton";
import { fetchConversationMessages } from "@/lib/conversation-client";

interface ConversationViewProps extends Omit<ConversationCardProps, "messages"> {
  // The search the conversation was found with, to highlight its matches
  query: string;
}

// Loads the open conversation. Give it a key: another conversation or search is another view.
export default function ConversationView({ query, ...card }: ConversationViewProps) {
  const { id } = card;
  const [messages, setMessages] = useState<Message[] | null>(null);
  const [hasFailed, setHasFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let isCurrent = true;
    fetchConversationMessages(id, query).then(
      (loaded) => isCurrent && setMessages(loaded),
      (error) => {
        console.error("Failed to load conversation:", error);
        if (isCurrent) setHasFailed(true);
      },
    );
    return () => {
      isCurrent = false;
    };
  }, [id, query, attempt]);

  const handleRetry = () => {
    setHasFailed(false);
    setAttempt((previous) => previous + 1);
  };

  if (hasFailed) {
    return (
      <div className="flex items-center gap-3 p-4 text-sm text-muted-foreground">
        <p>This conversation could not be loaded.</p>
        <Button variant="outline" size="sm" onClick={handleRetry}>
          Try again
        </Button>
      </div>
    );
  }
  if (!messages) return <ConversationSkeleton />;
  return <ConversationCard {...card} messages={messages} />;
}
