import { Skeleton } from "@/components/ui/input";

export default function MessagesLoading() {
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-[300px_1fr]">
      <Skeleton className="h-[520px] rounded-2xl" />
      <Skeleton className="h-[520px] rounded-2xl" />
    </div>
  );
}
