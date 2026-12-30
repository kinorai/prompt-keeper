import { Skeleton } from "@/components/ui/skeleton";

export const ConversationSkeleton = () => (
  <div className="space-y-3 p-2" aria-busy="true" aria-label="Loading conversation">
    <Skeleton className="h-7 w-48 rounded-md" />
    <Skeleton className="h-24 w-full rounded-lg" />
    <Skeleton className="h-40 w-full rounded-lg" />
  </div>
);
