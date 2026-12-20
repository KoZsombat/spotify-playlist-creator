"use client";

import { ArrowLeft, Heart, ListMusic, Loader2, Plus, Search, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { PlayTrackButton } from "@/components/track-player";
import { api } from "@/lib/client-utils";
import type { PlaylistSummaryDTO, TrackDTO } from "@/lib/types";

const MAX_SEEDS = 200;

type Mode = "search" | "liked" | "playlist";

type PickerError = { message: string; retry: () => void };

const MODES: { mode: Mode; label: string; icon: typeof Search }[] = [
  { mode: "search", label: "Search", icon: Search },
  { mode: "liked", label: "Liked songs", icon: Heart },
  { mode: "playlist", label: "Your playlists", icon: ListMusic },
];

function LoadingStatus({ label }: { label: string }) {
  return (
    <p role="status" aria-live="polite" className="flex items-center gap-2 text-xs text-muted">
      <Loader2 className="size-4 shrink-0 animate-spin" aria-hidden="true" />
      {label}
    </p>
  );
}

function EmptyState({
  message,
  actionLabel,
  onAction,
}: {
  message: string;
  actionLabel: string;
  onAction: () => void;
}) {
  return (
    <div className="rounded-panel bg-surface px-4 py-5 text-center">
      <p className="text-xs leading-relaxed text-muted">{message}</p>
      <button
        type="button"
        onClick={onAction}
        className="mt-3 inline-flex min-h-11 items-center rounded-pill bg-surface-2 px-4 text-xs font-medium text-fg transition-colors duration-150 hover:bg-surface-3 motion-reduce:transition-none sm:min-h-9"
      >
        {actionLabel}
      </button>
    </div>
  );
}

export function SeedPicker({
  seeds,
  onChange,
}: {
  seeds: TrackDTO[];
  onChange: (seeds: TrackDTO[]) => void;
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<TrackDTO[]>([]);
  const [searching, setSearching] = useState(false);
  const [mode, setMode] = useState<Mode>("search");
  const [sourceTracks, setSourceTracks] = useState<TrackDTO[]>([]);
  const [libraryPlaylists, setLibraryPlaylists] = useState<PlaylistSummaryDTO[] | null>(null);
  const [selectedPlaylist, setSelectedPlaylist] = useState("");
  const [loadingSource, setLoadingSource] = useState(false);
  const [error, setError] = useState<PickerError | null>(null);
  const [searchNonce, setSearchNonce] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const picksRef = useRef<HTMLUListElement>(null);
  const lastSeedCount = useRef(seeds.length);

  useEffect(() => {
    const grew = seeds.length > lastSeedCount.current;
    lastSeedCount.current = seeds.length;
    const list = picksRef.current;
    if (grew && list) list.scrollTop = list.scrollHeight;
  }, [seeds.length]);

  const trimmedQuery = query.trim();

  useEffect(() => {
    if (mode !== "search") return;
    if (trimmedQuery.length < 2) {
      setResults([]);
      setSearching(false);
      setError(null);
      return;
    }
    let cancelled = false;
    setSearching(true);
    setError(null);
    const handle = setTimeout(async () => {
      try {
        const data = await api<{ tracks: TrackDTO[] }>(
          `/api/tracks/search?q=${encodeURIComponent(trimmedQuery)}&limit=8`,
        );
        if (!cancelled) setResults(data.tracks);
      } catch (cause) {
        if (!cancelled) {
          setResults([]);
          setError({
            message: cause instanceof Error ? cause.message : "Search failed",
            retry: () => setSearchNonce((value) => value + 1),
          });
        }
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 320);

    return () => {
      cancelled = true;
      clearTimeout(handle);
    };
  }, [trimmedQuery, mode, searchNonce]);

  const isSelected = (id: string) => seeds.some((seed) => seed.id === id);

  function add(track: TrackDTO) {
    if (seeds.length >= MAX_SEEDS || isSelected(track.id)) return;
    onChange([...seeds, track]);
    setError(null);
    inputRef.current?.focus();
  }

  const addMany = (tracks: TrackDTO[]) => {
    if (seeds.length >= MAX_SEEDS) return;
    setError(null);
    const next = [...seeds];
    const ids = new Set(next.map((seed) => seed.id));
    for (const track of tracks) {
      if (next.length >= MAX_SEEDS) break;
      if (ids.has(track.id)) continue;
      ids.add(track.id);
      next.push(track);
    }
    if (next.length !== seeds.length) onChange(next);
  };

  function remove(id: string) {
    onChange(seeds.filter((seed) => seed.id !== id));
  }

  async function loadLiked() {
    setMode("liked");
    setSelectedPlaylist("");
    setLoadingSource(true);
    setError(null);
    setSourceTracks([]);
    try {
      const data = await api<{ tracks: TrackDTO[] }>("/api/library/liked?limit=200");
      setSourceTracks(data.tracks);
    } catch (cause) {
      setError({
        message: cause instanceof Error ? cause.message : "Could not load liked songs",
        retry: () => {
          void loadLiked();
        },
      });
    } finally {
      setLoadingSource(false);
    }
  }

  async function loadPlaylists(force = false) {
    setMode("playlist");
    setError(null);
    if (libraryPlaylists && !force) return;
    setLoadingSource(true);
    try {
      const data = await api<{ playlists: PlaylistSummaryDTO[] }>("/api/library/playlists");
      setLibraryPlaylists(data.playlists);
    } catch (cause) {
      setError({
        message: cause instanceof Error ? cause.message : "Could not load playlists",
        retry: () => {
          void loadPlaylists(true);
        },
      });
    } finally {
      setLoadingSource(false);
    }
  }

  async function loadPlaylistTracks(playlistId: string) {
    setSelectedPlaylist(playlistId);
    if (!playlistId) return;
    setLoadingSource(true);
    setError(null);
    setSourceTracks([]);
    try {
      const data = await api<{ tracks: { track: TrackDTO }[] }>(
        `/api/library/playlists/${playlistId}?limit=200`,
      );
      setSourceTracks(data.tracks.map((item) => item.track));
    } catch (cause) {
      setError({
        message: cause instanceof Error ? cause.message : "Could not load that playlist",
        retry: () => {
          void loadPlaylistTracks(playlistId);
        },
      });
    } finally {
      setLoadingSource(false);
    }
  }

  function selectMode(next: Mode) {
    if (next === "liked") {
      void loadLiked();
      return;
    }
    if (next === "playlist") {
      setSelectedPlaylist("");
      setError(null);
      void loadPlaylists();
      return;
    }
    setMode("search");
    setError(null);
  }

  function exitPlaylist() {
    setSelectedPlaylist("");
    setSourceTracks([]);
    setError(null);
  }

  const selectedPlaylistName =
    libraryPlaylists?.find((playlist) => playlist.id === selectedPlaylist)?.name ??
    "Selected playlist";

  const renderResult = (track: TrackDTO) => (
    <div
      key={track.id}
      className="flex items-center gap-2 rounded-control px-2 py-1.5 transition-colors duration-150 hover:bg-surface-2 motion-reduce:transition-none sm:gap-3"
    >
      <div className="size-10 shrink-0 overflow-hidden rounded-control bg-surface-3">
        {track.albumImage ? (
          <img
            src={track.albumImage}
            alt=""
            width={40}
            height={40}
            className="size-full object-cover"
          />
        ) : null}
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{track.name}</p>
        <p className="truncate text-xs text-muted">{track.artists}</p>
      </div>
      <PlayTrackButton track={track} />
      <button
        type="button"
        aria-label={`Add ${track.name}`}
        disabled={isSelected(track.id) || seeds.length >= MAX_SEEDS}
        onClick={() => add(track)}
        className="grid size-11 shrink-0 place-items-center rounded-pill text-muted transition-colors duration-150 hover:bg-surface-3 hover:text-main disabled:cursor-not-allowed disabled:opacity-40 motion-reduce:transition-none sm:size-8"
      >
        <Plus className="size-4" aria-hidden="true" />
      </button>
    </div>
  );

  const renderList = (tracks: TrackDTO[], noun: string) => (
    <div className="space-y-1">
      {tracks.length > 0 ? (
        <div className="flex items-center justify-between gap-3 px-2">
          <p className="text-[10px] font-medium tracking-[0.18em] uppercase text-muted">
            {tracks.length} {noun}
          </p>
          <button
            type="button"
            onClick={() => addMany(tracks)}
            disabled={seeds.length >= MAX_SEEDS || tracks.every((track) => isSelected(track.id))}
            className="inline-flex min-h-11 shrink-0 items-center rounded-pill px-3 text-[11px] font-medium text-muted transition-colors duration-150 hover:bg-surface-2 hover:text-fg disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-muted motion-reduce:transition-none sm:min-h-8 sm:px-2"
          >
            Add all
          </button>
        </div>
      ) : null}
      <div className="max-h-72 space-y-0.5 overflow-y-auto pr-1">{tracks.map(renderResult)}</div>
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm font-medium">
            Your picks ({seeds.length}/{MAX_SEEDS})
          </p>
          {seeds.length > 0 ? (
            <button
              type="button"
              className="inline-flex min-h-11 items-center rounded-pill px-3 text-xs font-medium text-muted transition-colors duration-150 hover:bg-surface-2 hover:text-fg motion-reduce:transition-none sm:min-h-8 sm:px-2"
              onClick={() => onChange([])}
            >
              Clear
            </button>
          ) : null}
        </div>
        {seeds.length === 0 ? (
          <p className="rounded-panel bg-surface px-4 py-3 text-xs leading-relaxed text-muted">
            Optional. Add up to {MAX_SEEDS} tracks you already want — the engine builds around them.
          </p>
        ) : (
          <ul ref={picksRef} className="max-h-72 space-y-1 overflow-y-auto pr-1">
            {seeds.map((track) => (
              <li
                key={track.id}
                className="flex items-center gap-2 rounded-control bg-surface px-2 py-1.5 sm:gap-3"
              >
                <div className="size-10 shrink-0 overflow-hidden rounded-control bg-surface-3">
                  {track.albumImage ? (
                    <img
                      src={track.albumImage}
                      alt=""
                      width={40}
                      height={40}
                      className="size-full object-cover"
                    />
                  ) : null}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{track.name}</p>
                  <p className="truncate text-xs text-muted">{track.artists}</p>
                </div>
                <PlayTrackButton track={track} />
                <button
                  type="button"
                  aria-label={`Remove ${track.name}`}
                  className="grid size-11 shrink-0 place-items-center rounded-pill text-muted transition-colors duration-150 hover:bg-surface-3 hover:text-danger motion-reduce:transition-none sm:size-8"
                  onClick={() => remove(track.id)}
                >
                  <X className="size-4" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div
        role="group"
        aria-label="Pick source"
        className="grid grid-cols-3 gap-1 rounded-panel bg-surface p-1"
      >
        {MODES.map(({ mode: option, label, icon: Icon }) => {
          const active = mode === option;
          return (
            <button
              key={option}
              type="button"
              aria-pressed={active}
              onClick={() => selectMode(option)}
              className={`flex min-h-11 flex-col items-center justify-center gap-0.5 rounded-control px-1 text-xs font-medium transition-colors duration-150 motion-reduce:transition-none sm:flex-row sm:gap-1.5 sm:px-2 ${
                active ? "bg-surface-3 text-fg" : "text-muted hover:bg-surface-2 hover:text-fg"
              }`}
            >
              <Icon className="size-4 shrink-0" aria-hidden="true" />
              <span className="max-w-full truncate">{label}</span>
            </button>
          );
        })}
      </div>

      {error ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-control bg-danger/10 px-3 py-2 text-xs text-danger"
        >
          <p className="min-w-0 flex-1 leading-relaxed">{error.message}</p>
          <button
            type="button"
            onClick={error.retry}
            className="inline-flex min-h-11 shrink-0 items-center rounded-pill px-3 text-xs font-medium transition-colors duration-150 hover:bg-danger/15 motion-reduce:transition-none sm:min-h-8"
          >
            Retry
          </button>
        </div>
      ) : null}

      {mode === "search" ? (
        <div className="space-y-3">
          <label className="block" htmlFor="seed-search">
            <span className="label">Search Spotify tracks</span>
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted"
                aria-hidden="true"
              />
              <input
                ref={inputRef}
                id="seed-search"
                type="search"
                className="input pl-9 text-base sm:text-sm"
                placeholder="Track, artist or album"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </div>
          </label>
          {searching ? (
            <LoadingStatus label="Searching Spotify…" />
          ) : trimmedQuery.length < 2 ? (
            <p className="py-4 text-center text-xs text-muted">
              Type at least two characters to search.
            </p>
          ) : !error && results.length === 0 ? (
            <EmptyState
              message={`No tracks match “${trimmedQuery}”.`}
              actionLabel="Clear search"
              onAction={() => {
                setQuery("");
                setResults([]);
                setError(null);
                inputRef.current?.focus();
              }}
            />
          ) : (
            renderList(results, "results")
          )}
        </div>
      ) : null}

      {mode === "liked" ? (
        loadingSource ? (
          <LoadingStatus label="Loading liked songs…" />
        ) : !error && sourceTracks.length === 0 ? (
          <EmptyState
            message="No liked songs in your Spotify library yet."
            actionLabel="Search tracks"
            onAction={() => selectMode("search")}
          />
        ) : (
          renderList(sourceTracks, "tracks")
        )
      ) : null}

      {mode === "playlist" && selectedPlaylist ? (
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={exitPlaylist}
              className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-pill px-3 text-xs font-medium text-muted transition-colors duration-150 hover:bg-surface-2 hover:text-fg motion-reduce:transition-none sm:min-h-8"
            >
              <ArrowLeft className="size-3.5" aria-hidden="true" />
              All playlists
            </button>
            <p className="min-w-0 flex-1 truncate text-right text-xs font-medium">
              {selectedPlaylistName}
            </p>
          </div>
          {loadingSource ? (
            <LoadingStatus label="Loading playlist tracks…" />
          ) : !error && sourceTracks.length === 0 ? (
            <EmptyState
              message="This playlist has no tracks."
              actionLabel="Back to playlists"
              onAction={exitPlaylist}
            />
          ) : (
            renderList(sourceTracks, "tracks")
          )}
        </div>
      ) : null}

      {mode === "playlist" && !selectedPlaylist ? (
        loadingSource ? (
          <LoadingStatus label="Loading your playlists…" />
        ) : libraryPlaylists && libraryPlaylists.length === 0 ? (
          <EmptyState
            message="No playlists you own yet. Spotify only exposes tracks of playlists you own or collaborate on."
            actionLabel="Search tracks"
            onAction={() => selectMode("search")}
          />
        ) : libraryPlaylists ? (
          <div className="space-y-1">
            {libraryPlaylists.map((playlist) => (
              <button
                key={playlist.id}
                type="button"
                onClick={() => {
                  void loadPlaylistTracks(playlist.id);
                }}
                className="flex min-h-11 w-full items-center gap-3 rounded-control px-3 py-2 text-left text-sm transition-colors duration-150 hover:bg-surface-2 motion-reduce:transition-none"
              >
                <span className="min-w-0 flex-1 truncate font-medium">{playlist.name}</span>
                <span className="shrink-0 font-mono text-xs tabular-nums text-muted">
                  {playlist.trackCount} {playlist.trackCount === 1 ? "track" : "tracks"}
                </span>
              </button>
            ))}
          </div>
        ) : null
      ) : null}
    </div>
  );
}
