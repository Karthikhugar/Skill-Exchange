import * as React from "react";
import { AuthSplitForm } from "@/components/auth/auth-split-form";

export const metadata = { title: "Create account" };

export default function SignupPage() {
  return (
    <React.Suspense fallback={<div className="min-h-screen bg-background" />}>
      <AuthSplitForm mode="signup" />
    </React.Suspense>
  );
}
