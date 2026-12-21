import { Plus } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PlaylistCard } from "@/components/playlist-card";
import { SignInButton } from "@/components/sign-in-button";
import { listCreations } from "@/lib/creations";
import { fallbackCreatedPlaylists, reconcileCreatedPlaylists } from "@/lib/creations-view";
import { formatDate } from "@/lib/client-utils";
import { getSession, getSpotifyAccessToken } from "@/lib/session";
import { accessiblePlaylists } from "@/lib/spotify/access";
import { getMe, getAllMyPlaylists, SpotifyError } from "@/lib/spotify/client";
import { toPlaylistSummary } from "@/lib/spotify/dto";
import type { PlaylistSummaryDTO } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const session = await getSession();
  if (!session) redirect("/");
  const user = session.user;
  const creations = await listCreations(user.id);

  let createdPlaylists = fallbackCreatedPlaylists(creations);
  let library: PlaylistSummaryDTO[] = [];
  let libraryTotal: number | null = null;
  let libraryError: string | null = null;
  try {
    const token = await getSpotifyAccessToken(user.id);
    const [me, playlists] = await Promise.all([getMe(token), getAllMyPlaylists(token)]);
    const accessible = accessiblePlaylists(playlists, me.id);
    library = accessible.slice(0, 6).map(toPlaylistSummary);
    libraryTotal = accessible.length;
    createdPlaylists = reconcileCreatedPlaylists(creations, accessible);
  } catch (error) {
    libraryError =
      error instanceof SpotifyError
        ? error.message
        : "Could not reach Spotify. Try signing in again.";
  }

  const totalTracks = createdPlaylists.reduce((sum, item) => sum + item.playlist.trackCount, 0);
  const firstName = user.name.split(" ")[0] ?? user.name;

  const stats: { label: string; value: number | null }[] = [
    { label: "playlists created here", value: createdPlaylists.length },
    { label: "tracks published", value: totalTracks },
    { label: "playlists in your library", value: libraryTotal },
  ];

  return (
    <div className="space-y-10">
      <section className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="eyebrow">Dashboard</p>
          <h1 className="mt-3 max-w-2xl text-balance text-xl font-semibold tracking-tight sm:text-display-sm">
            Hey {firstName}, what should this one sound like?
          </h1>
          <p className="mt-3 max-w-xl text-sm leading-relaxed text-muted">
            Describe a vibe in your own words, anchor it with a few tracks, and publish a playlist
            of up to 200 tracks to Spotify when it looks right.
          </p>
        </div>
        <Link href="/create" className="btn-primary shrink-0">
          <Plus className="size-4" aria-hidden="true" />
          New playlist
        </Link>
      </section>

      <section
        aria-label="Summary"
        className="grid gap-px overflow-hidden rounded-panel bg-surface-2 sm:grid-cols-3"
      >
        {stats.map((stat) => (
          <div key={stat.label} className="bg-surface p-4 sm:p-5">
            {stat.value === null ? (
              <p className="text-sm text-muted">Unavailable</p>
            ) : (
              <p className="font-mono text-xl tabular-nums">{stat.value}</p>
            )}
            <p className="mt-1 text-xs text-muted">{stat.label}</p>
          </div>
        ))}
      </section>

      <section>
        <div className="flex items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold tracking-tight">Made with Crate</h2>
            <p className="text-xs text-muted">Every playlist this app created on your account.</p>
          </div>
          <Link
            href="/playlists"
            className="inline-flex min-h-11 shrink-0 items-center text-xs font-medium text-accent transition-colors duration-150 hover:text-accent-soft motion-reduce:transition-none sm:min-h-0"
          >
            All playlists
          </Link>
        </div>

        {createdPlaylists.length === 0 ? (
          <div className="mt-4 rounded-panel bg-surface p-6">
            <p className="text-sm font-medium">No playlists yet.</p>
            <p className="mt-1 max-w-md text-sm leading-relaxed text-muted">
              Pick a name, describe the music, and review the tracks before publishing.
            </p>
            <Link href="/create" className="btn-primary btn-sm mt-4 h-11 sm:h-9">
              Start the creator
            </Link>
          </div>
        ) : (
          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            {createdPlaylists.slice(0, 6).map(({ id, createdAt, playlist }) => (
              <PlaylistCard
                key={id}
                href={`/playlists/${playlist.id}`}
                title={playlist.name}
                description={playlist.description}
                image={playlist.image}
                meta={`${playlist.trackCount} tracks, ${formatDate(createdAt)}`}
                badge={playlist.isPublic ? "Public" : "Private"}
              />
            ))}
          </div>
        )}
      </section>

      <section>
        <div className="flex items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold tracking-tight">From your library</h2>
            <p className="text-xs text-muted">
              The six most recent playlists in your Spotify account.
            </p>
          </div>
          <Link
            href="/playlists"
            className="inline-flex min-h-11 shrink-0 items-center text-xs font-medium text-accent transition-colors duration-150 hover:text-accent-soft motion-reduce:transition-none sm:min-h-0"
          >
            Browse all
          </Link>
        </div>

        {libraryError ? (
          <div role="alert" className="mt-4 rounded-panel bg-surface p-5">
            <p className="text-sm font-medium">Spotify library unavailable</p>
            <p className="mt-1 text-sm leading-relaxed text-muted">{libraryError}</p>
            <div className="mt-4">
              <SignInButton label="Sign in again" className="btn-primary btn-sm h-11 sm:h-9" />
            </div>
          </div>
        ) : library.length === 0 ? (
          <div className="mt-4 rounded-panel bg-surface p-6">
            <p className="text-sm font-medium">No playlists in your Spotify library yet.</p>
            <p className="mt-1 max-w-md text-sm leading-relaxed text-muted">
              Create your first playlist here and it will appear in both places.
            </p>
            <Link href="/create" className="btn-primary btn-sm mt-4 h-11 sm:h-9">
              New playlist
            </Link>
          </div>
        ) : (
          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            {library.map((playlist) => (
              <PlaylistCard
                key={playlist.id}
                href={`/playlists/${playlist.id}`}
                title={playlist.name}
                description={playlist.description}
                image={playlist.image}
                meta={`${playlist.trackCount} tracks, ${playlist.ownerName}`}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
