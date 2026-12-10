import { Skeleton } from "@/components/ui/input";

export default function AssistantLoading() {
  return (
    <div className="space-y-4">
      <Skeleton className="h-10 w-64" />
      <div className="grid min-h-[520px] grid-cols-1 gap-4 lg:grid-cols-[270px_1fr]">
        <Skeleton className="h-96 rounded-2xl" />
        <Skeleton className="h-[520px] rounded-2xl" />
      </div>
    </div>
  );
}
