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

export default async function PlaylistsPage() {
  const session = await getSession();
  if (!session) redirect("/");
  const user = session.user;

  const creations = await listCreations(user.id);

  let createdPlaylists = fallbackCreatedPlaylists(creations);
  let library: PlaylistSummaryDTO[] = [];
  let error: string | null = null;
  try {
    const token = await getSpotifyAccessToken(user.id);
    const [me, playlists] = await Promise.all([getMe(token), getAllMyPlaylists(token)]);
    const accessible = accessiblePlaylists(playlists, me.id);
    library = accessible.slice(0, 50).map(toPlaylistSummary);
    createdPlaylists = reconcileCreatedPlaylists(creations, accessible);
  } catch (cause) {
    error =
      cause instanceof SpotifyError
        ? cause.message
        : "Could not load your Spotify library. Try signing in again.";
  }

  const libraryCountLabel = error
    ? null
    : `${library.length} ${library.length === 1 ? "playlist" : "playlists"}`;

  return (
    <div className="space-y-10">
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="eyebrow">Playlists</p>
          <h1 className="mt-3 text-xl font-semibold tracking-tight sm:text-display-sm">
            Your library
          </h1>
          <p className="mt-3 max-w-xl text-sm leading-relaxed text-muted">
            Edit details, remove tracks, or start a new playlist from a description.
          </p>
        </div>
        <Link href="/create" className="btn-primary shrink-0">
          <Plus className="size-4" aria-hidden="true" />
          New playlist
        </Link>
      </header>

      <section>
        <div className="flex items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold tracking-tight">Created with Crate</h2>
            <p className="text-xs text-muted">Every playlist this app created on your account.</p>
          </div>
          <span className="shrink-0 text-xs text-muted">
            {createdPlaylists.length} {createdPlaylists.length === 1 ? "playlist" : "playlists"}
          </span>
        </div>
        {createdPlaylists.length === 0 ? (
          <div className="mt-4 rounded-panel bg-surface p-6">
            <p className="text-sm font-medium">No playlists created with Crate yet.</p>
            <p className="mt-1 max-w-md text-sm leading-relaxed text-muted">
              Describe a vibe, add a few anchor tracks, and publish your first playlist.
            </p>
            <Link href="/create" className="btn-primary btn-sm mt-4 h-11 sm:h-9">
              Start the creator
            </Link>
          </div>
        ) : (
          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            {createdPlaylists.map(({ id, createdAt, playlist }) => (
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
            <h2 className="text-lg font-semibold tracking-tight">Spotify library</h2>
            <p className="text-xs text-muted">
              Playlists you own or collaborate on, fetched live from Spotify.
            </p>
          </div>
          {libraryCountLabel ? (
            <span className="shrink-0 text-xs text-muted">{libraryCountLabel}</span>
          ) : null}
        </div>
        {error ? (
          <div role="alert" className="mt-4 rounded-panel bg-surface p-5">
            <p className="text-sm font-medium">Spotify library unavailable</p>
            <p className="mt-1 text-sm leading-relaxed text-muted">{error}</p>
            <div className="mt-4">
              <SignInButton label="Sign in again" className="btn-primary btn-sm h-11 sm:h-9" />
            </div>
          </div>
        ) : library.length === 0 ? (
          <div className="mt-4 rounded-panel bg-surface p-6">
            <p className="text-sm font-medium">No accessible playlists found.</p>
            <p className="mt-1 max-w-md text-sm leading-relaxed text-muted">
              Only playlists you own or collaborate on appear here. Publish a playlist from Crate
              and it will appear in your Spotify library.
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
                badge={playlist.isPublic ? "Public" : "Private"}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
