"use client";

import { ExternalLink, Pause, Play, X } from "lucide-react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import type { TrackDTO } from "@/lib/types";

export type PlayableTrack = Pick<
  TrackDTO,
  "id" | "name" | "artists" | "albumImage" | "url"
>;

type SpotifyController = {
  play: () => unknown;
  togglePlay: () => unknown;
  destroy: () => void;
};

type SpotifyIframeApi = {
  createController: (
    element: HTMLElement,
    options: { uri: string; width?: string | number; height?: string | number },
    callback: (controller: SpotifyController) => void,
  ) => void;
};

declare global {
  interface Window {
    onSpotifyIframeApiReady?: (api: SpotifyIframeApi) => void;
  }
}

/** The embed API sometimes returns a promise and sometimes undefined. */
function ignoreResult(result: unknown) {
  if (result && typeof (result as Promise<unknown>).catch === "function") {
    (result as Promise<unknown>).catch(() => {});
  }
}

const IFRAME_API_SRC = "https://open.spotify.com/embed/iframe-api/v1";
let iframeApi: Promise<SpotifyIframeApi> | null = null;

/** Loads Spotify's embed controller once; previews need no token or scope. */
function loadIframeApi(): Promise<SpotifyIframeApi> {
  if (iframeApi) return iframeApi;
  iframeApi = new Promise((resolve) => {
    window.onSpotifyIframeApiReady = (api) => resolve(api);
    const script = document.createElement("script");
    script.src = IFRAME_API_SRC;
    script.async = true;
    document.body.appendChild(script);
  });
  return iframeApi;
}

type PlayerContextValue = {
  currentId: string | null;
  playing: boolean;
  toggle: (track: PlayableTrack) => void;
};

const PlayerContext = createContext<PlayerContextValue | null>(null);

export function useTrackPlayer(): PlayerContextValue {
  const context = useContext(PlayerContext);
  if (!context) throw new Error("useTrackPlayer must be used inside TrackPlayerProvider");
  return context;
}

export function TrackPlayerProvider({ children }: { children: React.ReactNode }) {
  const [current, setCurrent] = useState<PlayableTrack | null>(null);
  const [playing, setPlaying] = useState(false);
  const hostRef = useRef<HTMLDivElement>(null);
  const controllerRef = useRef<SpotifyController | null>(null);

  const currentId = current?.id ?? null;

  useEffect(() => {
    const host = hostRef.current;
    if (!currentId || !host) return;
    // The embed API owns this element; keeping it out of React's tree avoids
    // removeChild conflicts when the track changes.
    const target = document.createElement("div");
    host.appendChild(target);
    let cancelled = false;
    loadIframeApi().then((api) => {
      if (cancelled) {
        target.remove();
        return;
      }
      api.createController(
        target,
        { uri: `spotify:track:${currentId}`, width: "100%", height: 80 },
        (controller) => {
          if (cancelled) {
            controller.destroy();
            return;
          }
          controllerRef.current = controller;
          // A click opened this track, so the browser should allow playback.
          ignoreResult(controller.play());
        },
      );
    });

    return () => {
      cancelled = true;
      const previous = controllerRef.current;
      controllerRef.current = null;
      try {
        previous?.destroy();
      } catch {
        // The container may already be gone; nothing to clean up then.
      }
      target.remove();
    };
  }, [currentId]);

  const toggle = useCallback(
    (track: PlayableTrack) => {
      if (current?.id === track.id) {
        const controller = controllerRef.current;
        if (!controller) return;
        setPlaying((value) => !value);
        ignoreResult(controller.togglePlay());
        return;
      }
      setCurrent(track);
      setPlaying(true);
    },
    [current?.id],
  );

  const close = () => {
    const controller = controllerRef.current;
    controllerRef.current = null;
    try {
      controller?.destroy();
    } catch {
      // Ignore teardown races.
    }
    setCurrent(null);
    setPlaying(false);
  };

  return (
    <PlayerContext.Provider value={{ currentId, playing, toggle }}>
      {children}
      {current ? (
        <div className="fixed inset-x-3 bottom-[calc(4.25rem+env(safe-area-inset-bottom))] z-50 rounded-panel bg-surface-2 p-3 sm:inset-x-auto sm:right-6 sm:bottom-6 sm:w-[380px]">
          <div className="flex items-center gap-3">
            <div className="size-10 shrink-0 overflow-hidden rounded-control bg-surface-3">
              {current.albumImage ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={current.albumImage}
                  alt=""
                  width={40}
                  height={40}
                  className="size-full object-cover"
                />
              ) : null}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{current.name}</p>
              <p className="truncate text-xs text-muted">{current.artists}</p>
            </div>
            <a
              href={current.url}
              target="_blank"
              rel="noreferrer"
              aria-label="Open in Spotify"
              className="inline-flex size-11 shrink-0 items-center justify-center rounded-pill text-muted transition-colors duration-150 hover:bg-surface-3 hover:text-fg motion-reduce:transition-none sm:size-8"
            >
              <ExternalLink className="size-4 sm:size-3.5" aria-hidden="true" />
            </a>
            <button
              type="button"
              aria-label="Close player"
              className="inline-flex size-11 shrink-0 items-center justify-center rounded-pill text-muted transition-colors duration-150 hover:bg-surface-3 hover:text-danger motion-reduce:transition-none sm:size-8"
              onClick={close}
            >
              <X className="size-4 sm:size-3.5" aria-hidden="true" />
            </button>
          </div>
          <div ref={hostRef} className="mt-2 h-20 overflow-hidden rounded-control" />
        </div>
      ) : null}
    </PlayerContext.Provider>
  );
}

export function PlayTrackButton({
  track,
  size = "sm",
}: {
  track: PlayableTrack;
  size?: "sm" | "md";
}) {
  const { currentId, playing, toggle } = useTrackPlayer();
  const active = currentId === track.id;
  const Icon = active && playing ? Pause : Play;
  return (
    <button
      type="button"
      aria-label={`${active && playing ? "Pause" : "Play"} ${track.name}`}
      aria-pressed={active && playing}
      className={`inline-flex shrink-0 items-center justify-center rounded-pill transition-colors duration-150 motion-reduce:transition-none ${
        size === "md" ? "size-11 sm:size-8" : "size-11 sm:size-7"
      } ${
        active
          ? "bg-main text-on-main hover:bg-main-hover"
          : "text-muted hover:bg-surface-3 hover:text-fg"
      }`}
      onClick={(event) => {
        event.stopPropagation();
        toggle(track);
      }}
    >
      <Icon className={size === "md" ? "size-4" : "size-3.5"} aria-hidden="true" />
    </button>
  );
}
