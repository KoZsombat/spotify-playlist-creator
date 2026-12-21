import type { ReactNode } from "react";
import { PlayTrackButton } from "@/components/track-player";
import type { TrackDTO } from "@/lib/types";
import { formatDuration } from "@/lib/client-utils";

export function TrackRow({
  track,
  index,
  action,
  showAlbum = true,
}: {
  track: TrackDTO;
  index?: number;
  action?: ReactNode;
  showAlbum?: boolean;
}) {
  return (
    <div className="group flex items-center gap-2.5 rounded-control px-2 py-2 transition-colors duration-150 hover:bg-surface-2 motion-reduce:transition-none sm:gap-3 sm:px-3">
      {index !== undefined ? (
        <span className="hidden w-5 shrink-0 text-right font-mono text-xs tabular-nums text-muted sm:block">
          {index}
        </span>
      ) : null}
      <PlayTrackButton track={track} size="md" />
      <div className="size-10 shrink-0 overflow-hidden rounded-control bg-surface-3">
        {track.albumImage ? (
          <img
            src={track.albumImage}
            alt=""
            width={40}
            height={40}
            loading="lazy"
            className="size-full object-cover"
          />
        ) : null}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-center gap-2">
          <a
            href={track.url}
            target="_blank"
            rel="noreferrer"
            title={`${track.name} by ${track.artists} — open in Spotify`}
            aria-label={`${track.name} by ${track.artists}. Open in Spotify`}
            className="inline-flex min-h-11 min-w-0 items-center text-sm font-medium transition-colors duration-150 hover:text-tone-accent motion-reduce:transition-none sm:min-h-0"
          >
            <span className="truncate">{track.name}</span>
          </a>
          {track.explicit ? (
            <span
              title="Explicit"
              className="inline-flex shrink-0 items-center rounded-pill bg-surface-3 px-1.5 text-xs font-medium leading-5 text-muted"
            >
              <span aria-hidden="true">E</span>
              <span className="sr-only">Explicit</span>
            </span>
          ) : null}
        </div>
        <p className="truncate text-xs text-muted">{track.artists}</p>
      </div>
      {showAlbum ? (
        <p className="hidden max-w-48 truncate text-xs text-muted md:block">{track.album}</p>
      ) : null}
      {track.year ? (
        <span className="hidden w-10 shrink-0 text-right font-mono text-xs tabular-nums text-muted sm:block">
          {track.year}
        </span>
      ) : null}
      <span className="hidden w-9 shrink-0 text-right font-mono text-xs tabular-nums text-muted sm:block">
        {formatDuration(track.durationMs)}
      </span>
      {action}
    </div>
  );
}
