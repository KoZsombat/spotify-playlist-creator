"use client";

import { LogOut } from "lucide-react";
import { authClient } from "@/lib/auth-client";

export function SignOutButton() {
  return (
    <button
      type="button"
      aria-label="Sign out"
      className="inline-flex h-11 w-11 items-center justify-center gap-2 rounded-pill bg-surface-2 text-sm font-medium text-muted transition-colors duration-150 hover:bg-surface-3 hover:text-fg disabled:cursor-not-allowed disabled:opacity-50 sm:h-9 sm:w-auto sm:px-3 motion-reduce:transition-none"
      onClick={async () => {
        await authClient.signOut();
        window.location.href = "/";
      }}
    >
      <LogOut className="size-4" aria-hidden="true" />
      <span className="hidden sm:inline">Sign out</span>
    </button>
  );
}
