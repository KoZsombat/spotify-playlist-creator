"use client";

import {
  LayoutDashboard,
  ListMusic,
  Plus,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { SignOutButton } from "./sign-out-button";
import { initials } from "@/lib/client-utils";

export type NavUser = {
  name: string;
  email: string;
  image?: string | null;
};

const NAV_ITEMS = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/create", label: "Create", icon: Plus },
  { href: "/playlists", label: "Playlists", icon: ListMusic },
];

function isActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function TopNav({ user }: { user: NavUser }) {
  const pathname = usePathname();

  return (
    <>
      <header className="sticky top-0 z-30 bg-surface">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-6">
            <Link
              href="/dashboard"
              className="flex h-11 items-center gap-2.5 rounded-control"
              aria-label="Crate dashboard"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/logo.svg" alt="" width={32} height={32} className="size-8" />
              <span className="text-base font-semibold tracking-tight">Crate</span>
            </Link>
            <nav aria-label="Main" className="hidden items-center gap-1 sm:flex">
              {NAV_ITEMS.map((item) => {
                const active = isActive(pathname, item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={`inline-flex h-10 items-center gap-2 rounded-control px-3 text-sm font-medium transition-colors duration-150 motion-reduce:transition-none ${
                      active
                        ? "bg-surface-2 text-fg"
                        : "text-muted hover:bg-surface-2 hover:text-fg"
                    }`}
                  >
                    <item.icon className="size-4" aria-hidden="true" />
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden text-right sm:block">
              <p className="text-sm font-medium leading-tight">{user.name}</p>
              <p className="text-xs leading-tight text-muted">{user.email}</p>
            </div>
            {user.image ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={user.image}
                alt=""
                width={36}
                height={36}
                className="size-9 rounded-pill object-cover"
                referrerPolicy="no-referrer"
              />
            ) : (
              <span
                aria-hidden="true"
                className="grid size-9 place-items-center rounded-pill bg-surface-2 text-xs font-semibold"
              >
                {initials(user.name)}
              </span>
            )}
            <SignOutButton />
          </div>
        </div>
      </header>

      <nav
        aria-label="Mobile"
        data-mobile-tabbar
        className="tab-bar fixed inset-x-0 bottom-0 z-40 grid grid-cols-3 gap-1 bg-surface px-3 pt-2 sm:hidden"
      >
        {NAV_ITEMS.map((item) => {
          const active = isActive(pathname, item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={`flex min-h-11 flex-col items-center justify-center gap-1 rounded-control text-xs font-medium transition-colors duration-150 motion-reduce:transition-none ${
                active
                  ? "bg-surface-2 text-main"
                  : "text-muted hover:bg-surface-2 hover:text-fg"
              }`}
            >
              <item.icon className="size-5" aria-hidden="true" />
              {item.label}
            </Link>
          );
        })}
      </nav>
    </>
  );
}
