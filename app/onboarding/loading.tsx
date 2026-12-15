import { Skeleton } from "@/components/ui/input";

export default function OnboardingLoading() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-12 space-y-6">
      <Skeleton className="h-3 w-full rounded-full" />
      <Skeleton className="h-96 w-full rounded-3xl" />
    </div>
  );
}
