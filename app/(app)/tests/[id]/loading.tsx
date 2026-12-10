import { Skeleton } from "@/components/ui/input";

export default function TestDetailLoading() {
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <Skeleton className="h-9 w-36" />
      <Skeleton className="h-96 w-full rounded-2xl" />
    </div>
  );
}
