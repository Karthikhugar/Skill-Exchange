import { Skeleton } from "@/components/ui/input";

export default function DoubtDetailLoading() {
  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <Skeleton className="h-8 w-44 rounded-xl" />
      <Skeleton className="h-48 w-full rounded-2xl" />
      <Skeleton className="h-32 w-full rounded-2xl" />
    </div>
  );
}
