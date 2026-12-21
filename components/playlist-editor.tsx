"use client";

import { ExternalLink, Music4, Save, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { TrackRow } from "@/components/track-row";
import { api } from "@/lib/client-utils";
import type { PlaylistDetailDTO, PlaylistTrackDTO } from "@/lib/types";

export function PlaylistEditor({ playlist }: { playlist: PlaylistDetailDTO }) {
  const router = useRouter();
  const [name, setName] = useState(playlist.name);
  const [description, setDescription] = useState(playlist.description);
  const [isPublic, setIsPublic] = useState(playlist.isPublic);
  const [collaborative, setCollaborative] = useState(playlist.collaborative);
  const [tracks, setTracks] = useState<PlaylistTrackDTO[]>(playlist.tracks);
  const [saving, setSaving] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmingRemove, setConfirmingRemove] = useState(false);
  const [removingPlaylist, setRemovingPlaylist] = useState(false);
  const removeTriggerRef = useRef<HTMLButtonElement>(null);
  const cancelRemoveRef = useRef<HTMLButtonElement>(null);

  const dirty =
    name !== playlist.name ||
    description !== playlist.description ||
    isPublic !== playlist.isPublic ||
    collaborative !== playlist.collaborative;

  useEffect(() => {
    if (confirmingRemove) cancelRemoveRef.current?.focus();
  }, [confirmingRemove]);

  const save = async () => {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await api(`/api/playlists/${playlist.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          name,
          description,
          isPublic,
          collaborative,
        }),
      });
      setNotice("Saved to Spotify.");
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Save failed");
    } finally {
      setSaving(false);
    }
  };

  const removeTrack = async (trackId: string) => {
    setRemovingId(trackId);
    setError(null);
    setNotice(null);
    try {
      await api(`/api/playlists/${playlist.id}/tracks`, {
        method: "DELETE",
        body: JSON.stringify({ trackIds: [trackId] }),
      });
      setTracks((current) => current.filter((item) => item.track.id !== trackId));
      setNotice("Track removed.");
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not remove track");
    } finally {
      setRemovingId(null);
    }
  };

  const cancelRemove = () => {
    setConfirmingRemove(false);
    removeTriggerRef.current?.focus();
  };

  const removePlaylist = async () => {
    setRemovingPlaylist(true);
    setError(null);
    setNotice(null);
    try {
      await api(`/api/playlists/${playlist.id}`, { method: "DELETE" });
      router.push("/playlists");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not remove playlist");
    } finally {
      setRemovingPlaylist(false);
    }
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-5 sm:flex-row sm:items-end">
        <div className="size-28 shrink-0 overflow-hidden rounded-panel bg-surface-2 sm:size-40">
          {playlist.image ? (
            <img
              src={playlist.image}
              alt=""
              width={160}
              height={160}
              className="size-full object-cover"
            />
          ) : (
            <span className="grid size-full place-items-center text-muted" aria-hidden="true">
              <Music4 className="size-8" />
            </span>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p className="eyebrow">{playlist.isPublic ? "Public playlist" : "Private playlist"}</p>
          <h1 className="mt-3 break-words text-xl font-semibold tracking-tight sm:text-display-sm">
            {playlist.name}
          </h1>
          <p className="mt-2 text-xs text-muted">
            {tracks.length} shown, {playlist.trackCount} total, {playlist.ownerName}
            {playlist.collaborative ? ", collaborative" : ""}
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <a
              href={playlist.url}
              target="_blank"
              rel="noreferrer"
              className="btn-primary btn-sm h-11 sm:h-9"
            >
              <ExternalLink className="size-3.5" aria-hidden="true" />
              Open in Spotify
            </a>
            <button
              ref={removeTriggerRef}
              type="button"
              className="btn-danger btn-sm h-11 sm:h-9"
              aria-expanded={confirmingRemove}
              aria-controls="remove-playlist-confirm"
              disabled={removingPlaylist}
              onClick={() => {
                setError(null);
                setConfirmingRemove(true);
              }}
            >
              <Trash2 className="size-3.5" aria-hidden="true" />
              Remove from library
            </button>
          </div>
        </div>
      </header>

      <div aria-live="polite">
        {confirmingRemove ? (
          <section
            id="remove-playlist-confirm"
            aria-label="Remove playlist confirmation"
            className="rounded-panel bg-surface-2 p-4"
          >
            <p className="text-sm leading-relaxed text-fg">
              Remove this playlist from your Spotify library? The playlist stays on Spotify for
              anyone with the link.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                ref={cancelRemoveRef}
                type="button"
                className="btn-ghost btn-sm h-11 sm:h-9"
                disabled={removingPlaylist}
                onClick={cancelRemove}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn-danger btn-sm h-11 sm:h-9"
                disabled={removingPlaylist}
                onClick={removePlaylist}
              >
                {removingPlaylist ? "Removing…" : "Confirm remove"}
              </button>
            </div>
          </section>
        ) : null}
      </div>

      {error ? (
        <p role="alert" className="rounded-control bg-danger/10 px-4 py-3 text-sm text-danger">
          {error}
        </p>
      ) : null}
      <div aria-live="polite">
        {notice ? (
          <p className="rounded-control bg-main-subtle px-4 py-3 text-sm text-tone-accent">
            {notice}
          </p>
        ) : null}
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
        <section className="min-w-0 space-y-4 rounded-panel bg-surface p-5">
          <h2 className="text-sm font-semibold">Details</h2>

          <label className="block">
            <span className="label">Name</span>
            <input
              className="input"
              value={name}
              maxLength={100}
              onChange={(event) => setName(event.target.value)}
            />
          </label>

          <label className="block">
            <span className="label">Description</span>
            <textarea
              className="input min-h-24 resize-y"
              value={description}
              maxLength={300}
              onChange={(event) => setDescription(event.target.value)}
            />
            <span className="mt-1 block text-right font-mono text-xs text-muted">
              {description.length}/300
            </span>
          </label>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="label">Visibility</span>
              <select
                className="select"
                value={isPublic ? "public" : "private"}
                onChange={(event) => setIsPublic(event.target.value === "public")}
              >
                <option value="private">Private</option>
                <option value="public">Public</option>
              </select>
            </label>
            <label className="block">
              <span className="label">Collaborative</span>
              <select
                className="select"
                value={collaborative ? "yes" : "no"}
                onChange={(event) => setCollaborative(event.target.value === "yes")}
                disabled={isPublic}
              >
                <option value="no">No</option>
                <option value="yes">Yes</option>
              </select>
            </label>
          </div>

          <button
            type="button"
            className="btn-primary w-full whitespace-nowrap"
            disabled={!dirty || saving}
            onClick={save}
          >
            <Save className="size-4" aria-hidden="true" />
            {saving ? "Saving…" : dirty ? "Save changes" : "No changes"}
          </button>
        </section>

        <section className="min-w-0 rounded-panel bg-surface p-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-sm font-semibold">Tracks</h2>
            <span className="text-xs text-muted">{tracks.length} shown</span>
          </div>
          <div className="mt-3 max-h-[38rem] space-y-0.5 overflow-y-auto pr-1">
            {tracks.length === 0 ? (
              <div className="rounded-control bg-surface-2 px-4 py-8 text-center">
                <p className="text-sm font-medium">This playlist is empty.</p>
                <p className="mt-1 text-xs leading-relaxed text-muted">
                  Add tracks from Create, or head back to your playlists.
                </p>
                <div className="mt-4 flex flex-wrap justify-center gap-2">
                  <Link href="/create" className="btn-primary btn-sm h-11 sm:h-9">
                    New playlist
                  </Link>
                  <Link href="/playlists" className="btn-ghost btn-sm h-11 sm:h-9">
                    Back to playlists
                  </Link>
                </div>
              </div>
            ) : (
              tracks.map((item, index) => (
                <TrackRow
                  key={`${item.track.id}-${index}`}
                  track={item.track}
                  index={index + 1}
                  showAlbum={false}
                  action={
                    <button
                      type="button"
                      aria-label={`Remove ${item.track.name}`}
                      title="Remove from playlist"
                      className="grid size-11 shrink-0 place-items-center rounded-pill text-muted transition-colors duration-150 hover:bg-surface-3 hover:text-danger disabled:opacity-40 motion-reduce:transition-none sm:size-8"
                      disabled={removingId === item.track.id}
                      onClick={() => removeTrack(item.track.id)}
                    >
                      <X className="size-4" aria-hidden="true" />
                    </button>
                  }
                />
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
