"use client";

import {
  ArrowLeft,
  ArrowRight,
  Check,
  ExternalLink,
  Loader2,
  RefreshCw,
  Sparkles,
  Trash2,
  Wand2,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { TrackRow } from "@/components/track-row";
import { api } from "@/lib/client-utils";
import { interpretHeuristic, summarizeIntent } from "@/lib/music/intent";
import type { GenerateResult, InterpretResult, PlaylistSummaryDTO, TrackDTO } from "@/lib/types";
import { IntentChips } from "./intent-chips";
import { SeedPicker } from "./seed-picker";

const STEPS = ["Basics", "Describe", "Your picks", "Review"];

const SUGGESTIONS = [
  "Rainy late-night synthwave for a long drive, 80s only, instrumental, nothing cheesy",
  "Warm Sunday morning: neo-soul, jazz and soft funk, no sad songs",
  "High-energy gym hip hop and drill, 2015+ only, explicit is fine",
  "Dreamy shoegaze and slow indie for reading in the rain",
];

type Created = PlaylistSummaryDTO & {
  warning: string | null;
  appended: number;
  appendedTo: boolean;
};

type FlowError = { message: string; scope: "generate" | "publish" };

function plural(count: number, singular: string, pluralForm = `${singular}s`) {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}

function matchStatus(match: GenerateResult["match"]): string {
  if (match.mode === "local") return "Local matching (Smart match off)";
  if (match.source === "llm") {
    return `Smart match: ${plural(match.relatedArtists, "related artist")} via language model`;
  }
  if (match.source === "deezer") {
    return `Smart match: ${plural(match.relatedArtists, "related artist")} via related-artist lookup`;
  }
  return "Local matching (no extra related artists found)";
}

function StatsLine({ result }: { result: GenerateResult }) {
  const { queries, candidates, artistCap } = result.stats;
  return (
    <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs leading-relaxed text-muted">
      <span>{plural(queries, "search", "searches")}</span>
      <span>{plural(candidates, "candidate")}</span>
      <span>
        {artistCap > 0 ? `at most ${plural(artistCap, "track")} per artist` : "no artist cap"}
      </span>
      <span>{result.engine === "llm" ? "model-refined brief" : "local parser"}</span>
    </p>
  );
}

function ErrorAlert({
  message,
  onRetry,
  retryDisabled,
}: {
  message: string;
  onRetry: () => void;
  retryDisabled?: boolean;
}) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 rounded-control bg-danger/10 px-4 py-3 text-sm text-danger"
    >
      <p className="min-w-0 flex-1 leading-relaxed">{message}</p>
      <button
        type="button"
        onClick={onRetry}
        disabled={retryDisabled}
        className="inline-flex min-h-11 shrink-0 items-center rounded-pill px-3 text-sm font-medium transition-colors duration-150 hover:bg-danger/15 disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none sm:min-h-9"
      >
        Retry
      </button>
    </div>
  );
}

function TrackListSkeleton() {
  return (
    <div aria-hidden="true" className="space-y-1">
      {Array.from({ length: 6 }, (_, index) => (
        <div key={index} className="flex items-center gap-3 rounded-control px-2 py-2 sm:px-3">
          <span className="size-11 shrink-0 rounded-pill bg-surface-3 sm:size-8" />
          <span className="size-10 shrink-0 rounded-control bg-surface-3" />
          <span className="min-w-0 flex-1 space-y-2">
            <span className="block h-3 w-1/2 rounded-pill bg-surface-3" />
            <span className="block h-3 w-1/3 rounded-pill bg-surface-3" />
          </span>
          <span className="h-3 w-9 shrink-0 rounded-pill bg-surface-3" />
        </div>
      ))}
    </div>
  );
}

const DRAFT_KEY = "crate:create-draft:v1";
const DRAFT_VERSION = 1;

type Draft = {
  version: number;
  step: number;
  name: string;
  description: string;
  isPublic: boolean;
  collaborative: boolean;
  brief: string;
  seeds: TrackDTO[];
  includeSeeds: boolean;
  size: number;
  appendTo: string;
  result: GenerateResult | null;
  tracks: TrackDTO[];
};

function isTrackDTO(value: unknown): value is TrackDTO {
  if (!value || typeof value !== "object") return false;
  const track = value as Partial<TrackDTO>;
  return (
    typeof track.id === "string" &&
    typeof track.name === "string" &&
    typeof track.artists === "string" &&
    typeof track.uri === "string"
  );
}

function isGenerateResult(value: unknown): value is GenerateResult {
  if (!value || typeof value !== "object") return false;
  const result = value as Partial<GenerateResult>;
  const intent = result.intent;
  return (
    Boolean(intent) &&
    typeof intent?.summary === "string" &&
    Array.isArray(intent?.genres) &&
    Array.isArray(intent?.moods) &&
    Array.isArray(intent?.occasions) &&
    Array.isArray(intent?.languages) &&
    Array.isArray(intent?.keywords) &&
    Array.isArray(intent?.excludeKeywords) &&
    Array.isArray(intent?.excludeTags) &&
    Array.isArray(intent?.includeArtists) &&
    Array.isArray(intent?.excludeArtists) &&
    Array.isArray(intent?.evidence) &&
    typeof intent?.energy === "number" &&
    typeof result.stats === "object" &&
    result.stats !== null &&
    typeof result.stats.queries === "number"
  );
}

function readDraft(): Draft | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw) as Partial<Draft>;
    if (data.version !== DRAFT_VERSION) return null;
    const isPublic = data.isPublic === true;
    return {
      version: DRAFT_VERSION,
      step: Math.min(3, Math.max(0, Math.trunc(Number(data.step) || 0))),
      name: typeof data.name === "string" ? data.name.slice(0, 100) : "",
      description: typeof data.description === "string" ? data.description.slice(0, 300) : "",
      isPublic,
      collaborative: data.collaborative === true && !isPublic,
      brief: typeof data.brief === "string" ? data.brief.slice(0, 1200) : "",
      seeds: Array.isArray(data.seeds) ? data.seeds.filter(isTrackDTO).slice(0, 200) : [],
      includeSeeds: data.includeSeeds !== false,
      size: Math.min(200, Math.max(10, Math.trunc(Number(data.size) || 50))),
      appendTo: typeof data.appendTo === "string" ? data.appendTo : "",
      result: isGenerateResult(data.result) ? data.result : null,
      tracks: Array.isArray(data.tracks) ? data.tracks.filter(isTrackDTO).slice(0, 200) : [],
    };
  } catch {
    return null;
  }
}

export function CreateWizard() {
  const [step, setStep] = useState(0);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [isPublic, setIsPublic] = useState(false);
  const [collaborative, setCollaborative] = useState(false);
  const [brief, setBrief] = useState("");
  const [seeds, setSeeds] = useState<TrackDTO[]>([]);
  const [includeSeeds, setIncludeSeeds] = useState(true);
  const [smart, setSmart] = useState(true);
  const [size, setSize] = useState(50);
  const [library, setLibrary] = useState<PlaylistSummaryDTO[] | null>(null);
  const [libraryFailed, setLibraryFailed] = useState(false);
  const [appendTo, setAppendTo] = useState("");
  const wizardRef = useRef<HTMLDivElement>(null);
  const firstStepRender = useRef(true);

  const [result, setResult] = useState<GenerateResult | null>(null);
  const [analysis, setAnalysis] = useState<{ key: string; data: InterpretResult } | null>(null);
  const [analysisStatus, setAnalysisStatus] = useState<"idle" | "loading" | "failed">("idle");
  const [tracks, setTracks] = useState<TrackDTO[]>([]);
  const [generating, setGenerating] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [created, setCreated] = useState<Created | null>(null);
  const [error, setError] = useState<FlowError | null>(null);
  const [draftLoaded, setDraftLoaded] = useState(false);
  const draftRef = useRef<Draft | null>(null);

  const preview = useMemo(() => {
    const intent = interpretHeuristic(brief);
    intent.summary = summarizeIntent(intent);
    return intent;
  }, [brief]);

  const reviewBrief = brief.trim();
  const seedIds = useMemo(() => seeds.map((seed) => seed.id), [seeds]);
  const analysisKey = `${reviewBrief}\n${seedIds.join(",")}`;
  const reviewIntent = analysis?.key === analysisKey ? analysis.data.intent : preview;
  const shownIntent = result?.intent ?? reviewIntent;

  useEffect(() => {
    if (step !== 3 || result) {
      setAnalysisStatus("idle");
      return;
    }
    if (reviewBrief.length < 3) return;
    let cancelled = false;
    setAnalysisStatus("loading");
    api<InterpretResult>("/api/interpret", {
      method: "POST",
      body: JSON.stringify({ description: reviewBrief, seedIds }),
    })
      .then((data) => {
        if (cancelled) return;
        setAnalysis({ key: analysisKey, data });
        setAnalysisStatus("idle");
      })
      .catch(() => {
        if (cancelled) return;
        setAnalysisStatus("failed");
      });
    return () => {
      cancelled = true;
    };
  }, [step, reviewBrief, seedIds, analysisKey, result]);

  useEffect(() => {
    if (firstStepRender.current) {
      firstStepRender.current = false;
      return;
    }
    wizardRef.current?.scrollIntoView({ block: "start" });
  }, [step]);

  const setPickedSeeds = (next: TrackDTO[]) => {
    setSeeds(next);
    if (includeSeeds && next.length > size) {
      setSize(Math.min(200, next.length));
    }
  };

  const canContinue =
    step === 0 ? name.trim().length > 0 : step === 1 ? brief.trim().length >= 3 : true;

  const busy = generating || publishing;

  const loadLibrary = useCallback(async () => {
    if (library) return;
    setLibraryFailed(false);
    try {
      const data = await api<{ playlists: PlaylistSummaryDTO[] }>("/api/library/playlists");
      setLibrary(data.playlists);
    } catch {
      setLibrary([]);
      setLibraryFailed(true);
    }
  }, [library]);

  useEffect(() => {
    const draft = readDraft();
    if (draft) {
      setStep(draft.step);
      setName(draft.name);
      setDescription(draft.description);
      setIsPublic(draft.isPublic);
      setCollaborative(draft.collaborative);
      setBrief(draft.brief);
      setSeeds(draft.seeds);
      setIncludeSeeds(draft.includeSeeds);
      setSize(draft.size);
      setAppendTo(draft.appendTo);
      setResult(draft.result);
      setTracks(draft.tracks);
      if (draft.step === 3) void loadLibrary();
    }
    setDraftLoaded(true);
  }, [loadLibrary]);

  useEffect(() => {
    if (!draftLoaded) return;
    if (created) {
      draftRef.current = null;
      try {
        window.localStorage.removeItem(DRAFT_KEY);
      } catch {
        // Storage can be unavailable in private mode; the creation still works.
      }
      return;
    }
    const draft: Draft = {
      version: DRAFT_VERSION,
      step,
      name,
      description,
      isPublic,
      collaborative,
      brief,
      seeds,
      includeSeeds,
      size,
      appendTo,
      result: result ? { ...result, tracks: [] } : null,
      tracks,
    };
    draftRef.current = draft;
    const timer = window.setTimeout(() => {
      try {
        window.localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
      } catch {
        // Quota or disabled storage should not break the wizard.
      }
    }, 300);
    return () => window.clearTimeout(timer);
  }, [
    draftLoaded,
    created,
    step,
    name,
    description,
    isPublic,
    collaborative,
    brief,
    seeds,
    includeSeeds,
    size,
    appendTo,
    result,
    tracks,
  ]);

  useEffect(() => {
    const flush = () => {
      const draft = draftRef.current;
      if (!draft) return;
      try {
        window.localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
      } catch {
        // Ignore disabled storage.
      }
    };
    window.addEventListener("pagehide", flush);
    return () => window.removeEventListener("pagehide", flush);
  }, []);

  const goNext = async () => {
    setError(null);
    if (step === 3) return;
    if (isPublic) setCollaborative(false);
    const next = step + 1;
    setStep(next);
    if (next === 3) await loadLibrary();
  };

  const generate = async () => {
    setGenerating(true);
    setError(null);
    try {
      const data = await api<GenerateResult>("/api/generate", {
        method: "POST",
        body: JSON.stringify({
          description: brief,
          seedIds: seeds.map((seed) => seed.id),
          includeSeeds,
          smart,
          limit: size,
        }),
      });
      setResult(data);
      setTracks(data.tracks);
      setStep(3);
      await loadLibrary();
    } catch (cause) {
      setError({
        message: cause instanceof Error ? cause.message : "Generation failed",
        scope: "generate",
      });
    } finally {
      setGenerating(false);
    }
  };

  const publish = async () => {
    setPublishing(true);
    setError(null);
    try {
      const response = await api<{
        playlist: PlaylistSummaryDTO;
        appended: number;
        warning: string | null;
      }>("/api/playlists", {
        method: "POST",
        body: JSON.stringify({
          name: name.trim(),
          description: (description.trim() || brief.trim()).slice(0, 300),
          isPublic,
          collaborative,
          trackIds: tracks.map((track) => track.id),
          intent: result?.intent ?? null,
          ...(appendTo ? { appendTo } : {}),
        }),
      });
      setCreated({
        ...response.playlist,
        appended: response.appended,
        warning: response.warning,
        appendedTo: Boolean(appendTo),
      });
    } catch (cause) {
      setError({
        message: cause instanceof Error ? cause.message : "Could not create playlist",
        scope: "publish",
      });
    } finally {
      setPublishing(false);
    }
  };

  const reset = () => {
    try {
      window.localStorage.removeItem(DRAFT_KEY);
    } catch {
      // Ignore disabled storage.
    }
    setStep(0);
    setName("");
    setDescription("");
    setIsPublic(false);
    setCollaborative(false);
    setBrief("");
    setSeeds([]);
    setIncludeSeeds(true);
    setSmart(true);
    setSize(50);
    setResult(null);
    setTracks([]);
    setCreated(null);
    setError(null);
    setLibrary(null);
    setLibraryFailed(false);
    setAppendTo("");
  };

  if (created) {
    return (
      <div className="mx-auto max-w-2xl rounded-panel bg-surface p-6 text-center sm:p-8">
        <div className="mx-auto size-28 overflow-hidden rounded-panel bg-surface-3">
          {created.image ? (
            <img
              src={created.image}
              alt=""
              width={112}
              height={112}
              className="size-full object-cover"
            />
          ) : (
            <span className="grid size-full place-items-center text-main">
              <Check className="size-10" aria-hidden="true" />
            </span>
          )}
        </div>
        <p className="eyebrow mt-5">Done</p>
        <h2 className="mt-2 text-2xl font-semibold tracking-tight">{created.name}</h2>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          {created.appended > 0
            ? created.appendedTo
              ? `${plural(created.appended, "track")} appended to the playlist on Spotify.`
              : `${plural(created.appended, "track")} added to the new playlist on Spotify.`
            : "The playlist was created, but Spotify reported a problem adding tracks."}
        </p>
        {created.warning ? (
          <p
            role="status"
            className="mx-auto mt-4 max-w-md rounded-control bg-warn/10 px-4 py-3 text-sm text-warn"
          >
            {created.warning}
          </p>
        ) : null}

        <div className="mt-6 flex flex-col justify-center gap-2 sm:flex-row">
          <a
            href={created.url}
            target="_blank"
            rel="noreferrer"
            className="btn-primary w-full sm:w-auto"
          >
            <ExternalLink className="size-4" aria-hidden="true" />
            Open in Spotify
          </a>
          <Link href={`/playlists/${created.id}`} className="btn-ghost w-full sm:w-auto">
            Manage in Crate
          </Link>
          <button type="button" className="btn-ghost w-full sm:w-auto" onClick={reset}>
            <RefreshCw className="size-4" aria-hidden="true" />
            Create another
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={wizardRef}
      className="grid scroll-mt-24 items-start gap-4 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,0.55fr)] lg:gap-6"
    >
      <div className="min-w-0 rounded-panel bg-surface">
        <div className="space-y-2 px-4 pt-4 sm:px-6 sm:pt-5">
          <p className="text-xs font-medium text-muted sm:hidden">
            Step {step + 1} of {STEPS.length}: {STEPS[step]}
          </p>
          <ol
            aria-label="Steps"
            className="flex items-center gap-1 rounded-panel bg-surface-2 p-1 sm:gap-2 sm:p-1.5"
          >
            {STEPS.map((label, index) => {
              const state = index === step ? "current" : index < step ? "done" : "upcoming";
              return (
                <li key={label} className="min-w-0 flex-1">
                  <button
                    type="button"
                    disabled={index >= step || busy}
                    aria-label={label}
                    aria-current={state === "current" ? "step" : undefined}
                    onClick={() => {
                      setError(null);
                      setStep(index);
                    }}
                    className={`flex min-h-11 w-full items-center justify-center gap-2 rounded-control px-2 text-left transition-colors duration-150 motion-reduce:transition-none disabled:cursor-default sm:justify-start ${
                      state === "current"
                        ? "bg-surface-3 text-fg"
                        : state === "done"
                          ? "text-fg hover:bg-surface-3"
                          : "text-muted"
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`grid size-7 shrink-0 place-items-center rounded-pill font-mono text-xs ${
                        state === "current"
                          ? "bg-main text-on-main"
                          : state === "done"
                            ? "bg-main-subtle text-tone-accent"
                            : "bg-surface-3 text-muted"
                      }`}
                    >
                      {state === "done" ? <Check className="size-3.5" /> : index + 1}
                    </span>
                    <span className="hidden truncate text-xs font-medium sm:inline sm:text-sm">
                      {label}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </div>

        <div className="space-y-6 p-4 sm:p-6">
          {step === 0 ? (
            <div className="space-y-5">
              <div>
                <h2 className="text-lg font-semibold tracking-tight">Give the playlist a home</h2>
                <p className="mt-1 text-sm leading-relaxed text-muted">
                  These settings are applied on Spotify exactly as chosen here.
                </p>
              </div>

              <label className="block" htmlFor="playlist-title">
                <span className="label">Title</span>
                <input
                  id="playlist-title"
                  className="input text-base sm:text-sm"
                  placeholder="Late night drive, 1986"
                  value={name}
                  maxLength={100}
                  onChange={(event) => setName(event.target.value)}
                  autoFocus
                />
              </label>

              <label className="block" htmlFor="playlist-description">
                <span className="label">Playlist description (optional)</span>
                <textarea
                  id="playlist-description"
                  className="input min-h-20 resize-y text-base sm:text-sm"
                  placeholder="What is this playlist for?"
                  value={description}
                  maxLength={300}
                  onChange={(event) => setDescription(event.target.value)}
                />
              </label>

              <fieldset>
                <legend className="label">Visibility</legend>
                <div className="grid gap-2 sm:grid-cols-2">
                  {[
                    {
                      value: false,
                      title: "Private",
                      body: "Only you (and collaborators) can open it.",
                    },
                    {
                      value: true,
                      title: "Public",
                      body: "Anyone with the link can listen.",
                    },
                  ].map((option) => (
                    <label
                      key={option.title}
                      className={`flex cursor-pointer items-start gap-3 rounded-panel p-4 transition-colors duration-150 motion-reduce:transition-none ${
                        isPublic === option.value
                          ? "bg-main-subtle"
                          : "bg-surface-2 hover:bg-surface-3"
                      }`}
                    >
                      <input
                        type="radio"
                        name="visibility"
                        value={option.value ? "public" : "private"}
                        checked={isPublic === option.value}
                        onChange={() => setIsPublic(option.value)}
                        className="mt-0.5 size-4 shrink-0 accent-main"
                      />
                      <span className="min-w-0">
                        <span className="block text-sm font-medium">{option.title}</span>
                        <span className="mt-0.5 block text-xs leading-relaxed text-muted">
                          {option.body}
                        </span>
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>

              <label
                className={`flex items-start gap-3 rounded-panel p-4 transition-colors duration-150 motion-reduce:transition-none ${
                  isPublic
                    ? "cursor-not-allowed bg-surface-2 opacity-60"
                    : "cursor-pointer bg-surface-2 hover:bg-surface-3"
                }`}
              >
                <input
                  type="checkbox"
                  className="mt-0.5 size-4 shrink-0 accent-main"
                  checked={collaborative}
                  disabled={isPublic}
                  onChange={(event) => setCollaborative(event.target.checked)}
                />
                <span className="min-w-0">
                  <span className="block text-sm font-medium">Collaborative</span>
                  <span className="mt-0.5 block text-xs leading-relaxed text-muted">
                    Let friends add tracks. Spotify requires collaborative playlists to be private,
                    so this turns visibility off.
                  </span>
                </span>
              </label>
            </div>
          ) : null}

          {step === 1 ? (
            <div className="space-y-5">
              <div>
                <h2 className="text-lg font-semibold tracking-tight">
                  Describe the music in your own words
                </h2>
                <p className="mt-1 text-sm leading-relaxed text-muted">
                  Type in your own words. Genres, moods, decades, languages and vetoes are read
                  live. Searches use genre and year filters plus seed and related artists; moods and
                  occasions shape the brief and Smart match because Spotify no longer exposes mood
                  metadata.
                </p>
              </div>

              <label className="block" htmlFor="playlist-brief">
                <span className="label">Brief</span>
                <textarea
                  id="playlist-brief"
                  className="input min-h-40 resize-y text-base leading-relaxed sm:text-sm"
                  placeholder="e.g. melancholic city pop for a rainy train ride, Japanese vocals welcome, nothing too upbeat"
                  value={brief}
                  maxLength={1200}
                  onChange={(event) => setBrief(event.target.value)}
                  autoFocus
                />
              </label>

              <div className="flex flex-wrap gap-2">
                {SUGGESTIONS.map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    title={suggestion}
                    className="inline-flex min-h-11 max-w-full items-center rounded-pill bg-surface-2 px-3.5 py-1.5 text-left text-xs leading-snug text-fg transition-colors duration-150 hover:bg-surface-3 hover:text-tone-accent motion-reduce:transition-none sm:min-h-0"
                    onClick={() => setBrief(suggestion)}
                  >
                    {suggestion.length > 52 ? `${suggestion.slice(0, 52)}…` : suggestion}
                  </button>
                ))}
              </div>

              <div className="rounded-panel bg-surface-2 p-4">
                <IntentChips intent={preview} />
              </div>
            </div>
          ) : null}

          {step === 2 ? (
            <div className="space-y-5">
              <div>
                <h2 className="text-lg font-semibold tracking-tight">
                  Anchor it with music you already chose
                </h2>
                <p className="mt-1 text-sm leading-relaxed text-muted">
                  Seeds steer the search and stay in the playlist unless you turn that off in
                  review.
                </p>
              </div>
              <SeedPicker seeds={seeds} onChange={setPickedSeeds} />
            </div>
          ) : null}

          {step === 3 ? (
            <div className="space-y-5">
              <div>
                <h2 className="text-lg font-semibold tracking-tight">Review and generate</h2>
                <p className="mt-1 text-sm leading-relaxed text-muted">
                  Choose how far matching reaches, then generate and review the tracks before
                  publishing to Spotify.
                </p>
              </div>

              <div className="space-y-1 rounded-panel bg-surface-2 p-4">
                <label className="flex min-h-11 cursor-pointer items-center gap-3">
                  <input
                    type="checkbox"
                    className="size-4 shrink-0 accent-main"
                    checked={smart}
                    disabled={busy}
                    aria-describedby="smart-match-help"
                    onChange={(event) => setSmart(event.target.checked)}
                  />
                  <span className="text-sm font-medium">Smart match</span>
                </label>
                <p id="smart-match-help" className="pl-7 text-xs leading-relaxed text-muted">
                  When on, Generate and Regenerate expand the brief and picks into similar artists:
                  through the configured language model when available, otherwise through a
                  related-artist lookup. When off, matching stays local to the brief and picks.
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-panel bg-surface-2 p-4">
                <div>
                  <p className="text-sm font-medium">Playlist size</p>
                  <p className="mt-0.5 text-xs text-muted">10 to 200 tracks</p>
                </div>
                <label className="flex items-center gap-2">
                  <input
                    type="number"
                    min={10}
                    max={200}
                    step={10}
                    value={size}
                    aria-label="Playlist size"
                    disabled={busy}
                    className="input w-24 text-right font-mono text-base sm:text-sm"
                    onChange={(event) => {
                      const value = Number(event.target.value);
                      if (!Number.isFinite(value)) return;
                      setSize(Math.min(200, Math.max(10, Math.round(value))));
                    }}
                  />
                  <span className="text-xs text-muted">tracks</span>
                </label>
              </div>

              {generating ? (
                <div className="space-y-4">
                  <button type="button" className="btn-primary w-full" disabled>
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                    Digging through Spotify…
                  </button>
                  <p
                    role="status"
                    aria-live="polite"
                    className="text-sm leading-relaxed text-muted"
                  >
                    Generating up to {size} tracks from your brief and picks. They will appear here
                    when the search finishes.
                  </p>
                  <TrackListSkeleton />
                </div>
              ) : !result ? (
                <div className="space-y-4">
                  <div>
                    <h3 className="text-base font-semibold">Ready to build {size} tracks</h3>
                    <p className="mt-1 text-sm leading-relaxed text-muted">
                      {seeds.length > 0
                        ? `${plural(seeds.length, "seed track")} will guide the search.`
                        : "No seeds: the description alone drives the search."}
                    </p>
                  </div>

                  <div className="rounded-panel bg-surface-2 p-4">
                    <IntentChips intent={reviewIntent} />
                    {analysisStatus === "loading" ? (
                      <p
                        role="status"
                        aria-live="polite"
                        className="mt-3 flex items-center gap-2 text-xs text-muted"
                      >
                        <Loader2 className="size-3.5 shrink-0 animate-spin" aria-hidden="true" />
                        {seeds.length > 0
                          ? "Reading your picks for extra tags…"
                          : "Reading the brief…"}
                      </p>
                    ) : analysisStatus === "failed" ? (
                      <p role="status" className="mt-3 text-xs leading-relaxed text-muted">
                        {seeds.length > 0
                          ? "Could not analyze your picks for extra tags. Your picks still guide the search."
                          : "Could not refine the brief tags. Generate still uses the local parser."}
                      </p>
                    ) : null}
                  </div>

                  {seeds.length > 0 ? (
                    <label className="flex cursor-pointer items-start gap-3 rounded-panel bg-surface-2 p-4">
                      <input
                        type="checkbox"
                        className="mt-0.5 size-4 shrink-0 accent-main"
                        checked={includeSeeds}
                        disabled={busy}
                        onChange={(event) => {
                          const checked = event.target.checked;
                          setIncludeSeeds(checked);
                          if (checked && seeds.length > size) {
                            setSize(Math.min(200, seeds.length));
                          }
                        }}
                      />
                      <span className="text-sm leading-relaxed text-muted">
                        Include my {plural(seeds.length, "pick")} in the final {size}
                      </span>
                    </label>
                  ) : null}

                  {error?.scope === "generate" ? (
                    <ErrorAlert message={error.message} onRetry={generate} retryDisabled={busy} />
                  ) : null}

                  {includeSeeds && seeds.length > size ? (
                    <p className="rounded-control bg-warn/10 px-3 py-2 text-[11px] leading-relaxed text-warn">
                      Only the first {size} of your {seeds.length} picks fit. Raise the playlist
                      size to include them all.
                    </p>
                  ) : null}

                  <button
                    type="button"
                    className="btn-primary w-full"
                    disabled={busy}
                    aria-describedby="smart-match-help"
                    onClick={generate}
                  >
                    <Wand2 className="size-4" aria-hidden="true" />
                    Generate {size} tracks
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-end justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="text-base font-semibold">
                        {tracks.length === 0
                          ? "No matching tracks found"
                          : `${plural(tracks.length, "track")} ready`}
                      </h3>
                      {result ? <StatsLine result={result} /> : null}
                    </div>
                    <button
                      type="button"
                      className="btn btn-ghost"
                      disabled={busy}
                      aria-describedby="smart-match-help"
                      onClick={generate}
                    >
                      <RefreshCw className="size-4" aria-hidden="true" />
                      Regenerate
                    </button>
                  </div>

                  {error?.scope === "generate" ? (
                    <ErrorAlert message={error.message} onRetry={generate} retryDisabled={busy} />
                  ) : null}

                  {result ? (
                    <div className="space-y-3 rounded-panel bg-surface-2 p-4">
                      <div className="space-y-1">
                        <p role="status" aria-live="polite" className="text-sm font-medium">
                          {matchStatus(result.match)}
                        </p>
                        <p className="text-xs leading-relaxed text-muted">
                          {result.match.mode === "smart"
                            ? result.match.source === "none"
                              ? "No extra related artists came back, so the brief and picks were matched locally."
                              : "Related artists were added as their own search group alongside the brief and picks."
                            : "Smart match is off, so the brief and picks were matched locally."}
                        </p>
                      </div>
                      {result.stats.warnings.length > 0 ? (
                        <div
                          role="status"
                          aria-live="polite"
                          className="space-y-1.5 rounded-control bg-warn/10 px-4 py-3 text-sm text-warn"
                        >
                          {result.stats.warnings.map((warning, index) => (
                            <p key={`${warning}-${index}`} className="leading-relaxed">
                              {warning}
                            </p>
                          ))}
                          <p className="text-xs leading-relaxed text-warn/90">
                            Add a pick in step 3 or broaden the brief in step 2 to get a fuller
                            list.
                          </p>
                        </div>
                      ) : null}
                    </div>
                  ) : null}

                  <div className="rounded-panel bg-surface-2 p-4">
                    <p className="text-xs font-medium text-muted">
                      {shownIntent.evidence.some((item) => item.source === "picks")
                        ? "How the brief and picks were read"
                        : "How the brief was read"}
                    </p>
                    <p className="mt-1 text-sm leading-relaxed text-fg">{shownIntent.summary}</p>
                  </div>

                  {tracks.length === 0 ? (
                    <div className="rounded-panel bg-surface-2 p-4">
                      <p className="text-sm font-medium">
                        No tracks matched this brief on Spotify.
                      </p>
                      <p className="mt-1 text-xs leading-relaxed text-muted">
                        Broaden the brief in step 2 or add a pick in step 3, then generate again.
                        Nothing off-brief was added.
                      </p>
                      <div className="mt-3 flex flex-wrap gap-2">
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm h-11 sm:h-9"
                          onClick={() => {
                            setError(null);
                            setStep(1);
                          }}
                        >
                          Edit brief
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm h-11 sm:h-9"
                          onClick={() => {
                            setError(null);
                            setStep(2);
                          }}
                        >
                          Add a pick
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="max-h-[30rem] space-y-0.5 overflow-y-auto pr-1">
                      {tracks.map((track, index) => (
                        <TrackRow
                          key={track.id}
                          track={track}
                          index={index + 1}
                          action={
                            <button
                              type="button"
                              aria-label={`Remove ${track.name}`}
                              disabled={busy}
                              className="grid size-11 shrink-0 place-items-center rounded-pill text-muted transition-colors duration-150 hover:bg-surface-3 hover:text-danger disabled:cursor-not-allowed disabled:opacity-40 motion-reduce:transition-none sm:size-8"
                              onClick={() =>
                                setTracks((current) =>
                                  current.filter((item) => item.id !== track.id),
                                )
                              }
                            >
                              <Trash2 className="size-4" aria-hidden="true" />
                            </button>
                          }
                        />
                      ))}
                    </div>
                  )}

                  <div className="space-y-4 rounded-panel bg-surface-2 p-4">
                    <label className="block" htmlFor="playlist-destination">
                      <span className="label">Destination</span>
                      <select
                        id="playlist-destination"
                        className="select text-base sm:text-sm"
                        value={appendTo}
                        disabled={busy}
                        onChange={(event) => setAppendTo(event.target.value)}
                      >
                        <option value="">Create a new playlist</option>
                        {(library ?? []).map((playlist) => (
                          <option key={playlist.id} value={playlist.id}>
                            Append to: {playlist.name}
                          </option>
                        ))}
                      </select>
                    </label>

                    {libraryFailed ? (
                      <p role="status" className="text-xs leading-relaxed text-warn">
                        Could not load your Spotify playlists. You can still create a new playlist.
                      </p>
                    ) : null}

                    {appendTo ? (
                      <p className="text-xs leading-relaxed text-muted">
                        Tracks are appended to the selected playlist. The title and description from
                        step one are ignored.
                      </p>
                    ) : (
                      <p className="text-xs leading-relaxed text-muted">
                        Will be created as{" "}
                        <span className="font-medium text-fg">{name || "Untitled playlist"}</span>,{" "}
                        {isPublic ? "public" : "private"}
                        {collaborative ? ", collaborative" : ""}.
                      </p>
                    )}

                    {error?.scope === "publish" ? (
                      <ErrorAlert message={error.message} onRetry={publish} retryDisabled={busy} />
                    ) : null}

                    <button
                      type="button"
                      className="btn-primary w-full"
                      disabled={busy || tracks.length === 0}
                      onClick={publish}
                    >
                      {publishing ? (
                        <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <Sparkles className="size-4" aria-hidden="true" />
                      )}
                      {publishing
                        ? "Talking to Spotify…"
                        : appendTo
                          ? `Add ${plural(tracks.length, "track")} to playlist`
                          : `Create playlist with ${plural(tracks.length, "track")}`}
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : null}
        </div>

        <div className="flex items-center justify-between gap-3 rounded-b-panel bg-bg-subtle px-4 py-3 sm:px-6">
          <button
            type="button"
            className="btn btn-ghost"
            disabled={step === 0 || busy}
            onClick={() => {
              setError(null);
              setStep((current) => Math.max(0, current - 1));
            }}
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            Back
          </button>

          {step < 3 ? (
            <button
              type="button"
              className="btn-primary"
              disabled={!canContinue || busy}
              onClick={goNext}
            >
              Continue
              <ArrowRight className="size-4" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-ghost"
              disabled={busy}
              onClick={() => {
                setError(null);
                setStep(0);
              }}
            >
              Edit basics
            </button>
          )}
        </div>
      </div>

      <aside className="min-w-0 space-y-5 rounded-panel bg-surface p-4 sm:p-5 lg:sticky lg:top-24">
        <div>
          <p className="text-xs font-medium text-muted">Brief</p>
          <p className="mt-1 truncate text-sm font-semibold">{name || "Untitled playlist"}</p>
          <p className="mt-0.5 text-xs text-muted">
            {isPublic ? "Public" : "Private"}
            {collaborative ? ", collaborative" : ""}
          </p>
        </div>

        <p className="line-clamp-4 text-sm leading-relaxed text-muted">
          {brief || "No description yet."}
        </p>

        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-control bg-surface-2 px-3 py-3">
            <p className="font-mono text-base tabular-nums">{seeds.length}</p>
            <p className="mt-0.5 text-xs text-muted">{seeds.length === 1 ? "pick" : "picks"}</p>
          </div>
          <div className="rounded-control bg-surface-2 px-3 py-3">
            <p className="font-mono text-base tabular-nums">{tracks.length || "—"}</p>
            <p className="mt-0.5 text-xs text-muted">{tracks.length === 1 ? "track" : "tracks"}</p>
          </div>
        </div>

        {result ? (
          <p className="text-xs leading-relaxed text-muted">
            {result.stats.sourceTracks > 0
              ? `${plural(result.stats.sourceTracks, "pick")} kept at the core`
              : "Generated from the description"}
            {result.stats.artistCap > 0
              ? `. Up to ${plural(result.stats.artistCap, "track")} by one artist.`
              : ". No artist cap."}
          </p>
        ) : null}
      </aside>
    </div>
  );
}
