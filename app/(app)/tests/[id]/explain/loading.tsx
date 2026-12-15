import { Skeleton } from "@/components/ui/input";

export default function ExplainLoading() {
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Skeleton className="h-8 w-44" />
      <Skeleton className="aspect-video w-full rounded-2xl" />
      <Skeleton className="h-24 w-full rounded-2xl" />
    </div>
  );
}
