import { Skeleton } from "@/components/ui/input";

export default function VerifyLoading() {
  return (
    <div className="mx-auto max-w-2xl px-4 py-14 space-y-6">
      <Skeleton className="mx-auto h-8 w-56" />
      <Skeleton className="h-72 w-full rounded-2xl" />
    </div>
  );
}
