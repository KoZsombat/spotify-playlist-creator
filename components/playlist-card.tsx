import Link from "next/link";
import { Music4 } from "lucide-react";

export function PlaylistCard({
  href,
  title,
  description,
  image,
  meta,
  badge,
}: {
  href: string;
  title: string;
  description?: string;
  image?: string | null;
  meta: string;
  badge?: string;
}) {
  return (
    <Link
      href={href}
      className="group flex items-center gap-3 rounded-control bg-surface p-3 transition-colors duration-150 hover:bg-surface-2 motion-reduce:transition-none"
    >
      <div className="size-12 shrink-0 overflow-hidden rounded-control bg-surface-3">
        {image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={image}
            alt=""
            width={48}
            height={48}
            loading="lazy"
            className="size-full object-cover"
          />
        ) : (
          <span className="grid size-full place-items-center text-muted" aria-hidden="true">
            <Music4 className="size-5" />
          </span>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <p className="min-w-0 line-clamp-2 break-words text-sm font-medium leading-snug group-hover:text-accent-soft">
            {title}
          </p>
          {badge ? <span className="chip shrink-0">{badge}</span> : null}
        </div>
        {description ? (
          <p className="mt-0.5 line-clamp-1 break-words text-xs text-muted">{description}</p>
        ) : null}
        <p className="mt-1 text-xs text-muted">{meta}</p>
      </div>
    </Link>
  );
}
