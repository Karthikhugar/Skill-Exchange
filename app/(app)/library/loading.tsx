import { Skeleton } from "@/components/ui/input";
import { VideoGridSkeleton } from "@/components/shared/data-states";

export default function LibraryLoading() {
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-8 w-56" />
      </div>
      <div className="flex gap-3">
        <Skeleton className="h-11 flex-1" />
        <Skeleton className="h-11 w-40" />
      </div>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[270px_1fr]">
        <Skeleton className="hidden h-[520px] rounded-2xl lg:block" />
        <VideoGridSkeleton count={6} />
      </div>
    </div>
  );
}
