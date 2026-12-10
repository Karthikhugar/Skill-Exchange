import Link from "next/link";
import { Compass, Home } from "lucide-react";
import { Button } from "@/components/ui/button";
import { BrandLogo } from "@/components/shared/brand-logo";

export default function NotFoundPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background px-4 text-center text-foreground">
      <BrandLogo className="mb-8" />
      <span className="mb-4 inline-flex items-center rounded-full border border-border bg-secondary px-3 py-1 text-xs font-semibold text-primary">
        404 · Page not found
      </span>
      <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">
        We couldn&apos;t find that lesson or page
      </h1>
      <p className="mt-3 max-w-md text-sm text-muted-foreground">
        The link may have moved, expired, or require different account
        permissions.
      </p>
      <div className="mt-7 flex flex-wrap justify-center gap-3">
        <Button asChild>
          <Link href="/dashboard">
            <Home className="h-4 w-4" />
            Go to dashboard
          </Link>
        </Button>
        <Button variant="outline" asChild>
          <Link href="/library">
            <Compass className="h-4 w-4" />
            Browse library
          </Link>
        </Button>
      </div>
    </div>
  );
}
