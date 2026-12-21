"use client";

import { X } from "lucide-react";
import type { Intent } from "@/lib/types";

const ENERGY_LABEL = (energy: number) =>
  energy <= 0.3 ? "low energy" : energy <= 0.55 ? "mid energy" : "high energy";

export function IntentChips({ intent }: { intent: Intent }) {
  const positives = intent.evidence.filter(
    (item) => item.kind !== "energy" && item.source !== "picks",
  );
  const picks = intent.evidence.filter((item) => item.kind !== "energy" && item.source === "picks");
  const exclusions = [
    ...intent.excludeTags.map((tag) => ({ label: tag, kind: "exclude" })),
    ...intent.excludeKeywords.map((keyword) => ({ label: keyword, kind: "exclude" })),
  ];
  const energyPercent = Math.round(intent.energy * 100);

  return (
    <div className="space-y-4">
      <div>
        <p className="text-xs font-medium text-muted">What the brief says</p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {positives.length === 0 ? (
            <span className="text-xs leading-relaxed text-muted">
              Nothing specific yet. Mention genres, moods, eras or an occasion.
            </span>
          ) : (
            positives.map((item, index) => (
              <span key={`${item.kind}-${item.label}-${index}`} className="chip-accent">
                {item.label}
              </span>
            ))
          )}
        </div>
      </div>

      {picks.length > 0 ? (
        <div>
          <p className="text-xs font-medium text-muted">From your picks</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {picks.map((item, index) => (
              <span key={`${item.kind}-${item.label}-${index}`} className="chip-accent">
                {item.label}
              </span>
            ))}
          </div>
        </div>
      ) : null}

      {exclusions.length > 0 ? (
        <div>
          <p className="text-xs font-medium text-muted">Excluded</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {exclusions.map((item, index) => (
              <span key={`${item.label}-${index}`} className="chip bg-danger/10 text-danger">
                <X className="size-3 shrink-0" aria-hidden="true" />
                {item.label}
              </span>
            ))}
          </div>
        </div>
      ) : null}

      <div>
        <div className="flex items-center justify-between gap-2 text-xs text-muted">
          <span className="font-medium">Energy</span>
          <span>{ENERGY_LABEL(intent.energy)}</span>
        </div>
        <div
          role="progressbar"
          aria-label="Energy"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={energyPercent}
          aria-valuetext={ENERGY_LABEL(intent.energy)}
          className="mt-2 h-1.5 w-full overflow-hidden rounded-pill bg-surface-3"
        >
          <div
            className="h-full rounded-pill bg-main transition-[width] duration-150 motion-reduce:transition-none"
            style={{ width: `${energyPercent}%` }}
          />
        </div>
      </div>
    </div>
  );
}
