import * as React from "react";
import { AuthSplitForm } from "@/components/auth/auth-split-form";

export const metadata = { title: "Sign in" };

export default function LoginPage() {
  return (
    <React.Suspense fallback={<div className="min-h-screen bg-background" />}>
      <AuthSplitForm mode="login" />
    </React.Suspense>
  );
}
