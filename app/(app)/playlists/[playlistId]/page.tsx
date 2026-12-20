import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { PlaylistEditor } from "@/components/playlist-editor";
import { SignInButton } from "@/components/sign-in-button";
import { getSession, getSpotifyAccessToken } from "@/lib/session";
import { getPlaylist, getPlaylistTracks, SpotifyError } from "@/lib/spotify/client";
import { toPlaylistSummary, toTrackDTO } from "@/lib/spotify/dto";

export const dynamic = "force-dynamic";

const ID = /^[A-Za-z0-9]{22}$/;

export default async function PlaylistDetailPage({
  params,
}: {
  params: Promise<{ playlistId: string }>;
}) {
  const { playlistId } = await params;
  if (!ID.test(playlistId)) notFound();

  const session = await getSession();
  if (!session) redirect("/");
  const user = session.user;

  try {
    const token = await getSpotifyAccessToken(user.id);
    const [playlist, page] = await Promise.all([
      getPlaylist(token, playlistId),
      getPlaylistTracks(token, playlistId, { limit: 100 }),
    ]);

    const detail = {
      ...toPlaylistSummary(playlist),
      snapshotId: playlist.snapshot_id ?? "",
      tracks: page.items
        .filter((item) => item.track)
        .map((item) => ({ addedAt: item.added_at, track: toTrackDTO(item.track!) })),
    };

    return <PlaylistEditor playlist={detail} />;
  } catch (error) {
    const cause =
      error instanceof SpotifyError
        ? error.message
        : "Spotify did not return this playlist. It may have been deleted or belongs to another account.";

    return (
      <div className="max-w-2xl">
        <div className="rounded-panel bg-surface p-6">
          <p className="eyebrow">Playlist</p>
          <h1 className="mt-3 text-xl font-semibold tracking-tight sm:text-display-sm">
            Playlist unavailable
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-muted">{cause}</p>
          <div className="mt-5 flex flex-wrap items-center gap-2">
            <Link
              href={`/playlists/${playlistId}`}
              className="btn-primary btn-sm h-11 sm:h-9"
            >
              Try again
            </Link>
            <SignInButton label="Sign in again" className="btn-ghost btn-sm h-11 sm:h-9" />
            <Link href="/playlists" className="btn-ghost btn-sm h-11 sm:h-9">
              Back to playlists
            </Link>
          </div>
        </div>
      </div>
    );
  }
}
