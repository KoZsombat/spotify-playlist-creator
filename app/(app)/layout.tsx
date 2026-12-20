import { redirect } from "next/navigation";
import { TopNav } from "@/components/top-nav";
import { TrackPlayerProvider } from "@/components/track-player";
import { getSession } from "@/lib/session";

export default async function AppLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const session = await getSession();
  if (!session) redirect("/");

  return (
    <TrackPlayerProvider>
      <div className="flex min-h-dvh flex-col bg-bg">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:top-3 focus:left-3 focus:z-50 focus:inline-flex focus:h-11 focus:items-center focus:rounded-pill focus:bg-main focus:px-5 focus:text-sm focus:font-medium focus:text-on-main"
        >
          Skip to content
        </a>
        <TopNav
          user={{
            name: session.user.name,
            email: session.user.email,
            image: session.user.image,
          }}
        />
        <main
          id="main"
          tabIndex={-1}
          className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 max-sm:pb-24 sm:px-6 sm:py-10"
        >
          {children}
        </main>
      </div>
    </TrackPlayerProvider>
  );
}
