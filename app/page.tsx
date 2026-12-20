import { ArrowRight } from "lucide-react";
import { redirect } from "next/navigation";
import { SignInButton } from "@/components/sign-in-button";
import { publicOrigin, spotifyConfigured } from "@/lib/auth";
import { interpretHeuristic, summarizeIntent } from "@/lib/music/intent";
import { planQueries } from "@/lib/music/planner";
import { getSession } from "@/lib/session";

const SAMPLE_BRIEF =
  "Rainy late-night synthwave for a long drive, 80s only, instrumental, nothing cheesy";

const STEPS = [
  {
    title: "Basics",
    body: "Name the playlist, write a description, and choose public or private and collaborative.",
  },
  {
    title: "Describe",
    body: "Write one sentence about genres, decade, language, moods, and what to leave out. The parser turns it into field-filtered Spotify searches, with an optional LLM pass when configured.",
  },
  {
    title: "Picks",
    body: "Add a few tracks you already chose. Their artists steer searches and Smart match expands them into related artists; the seed tracks can stay in the final list.",
  },
  {
    title: "Review",
    body: "Choose 10 to 200 tracks, remove what you do not want, then publish. Each artist appears at most twice by default. Nothing is written to Spotify until you publish.",
  },
];

const LIMITS = [
  {
    term: "Search",
    detail: "10 results per page and up to 100 per query; the client paginates with offset.",
  },
  {
    term: "Era and genre filters",
    detail:
      "genre: and year: field filters keep words out of search, and ranges wider than 24 years are split into year slices.",
  },
  {
    term: "No mood metadata",
    detail:
      "Moods and occasions never go to search. Spotify retired audio features, so those words shape the brief and Smart match instead.",
  },
  {
    term: "Optional LLM",
    detail:
      "With LLM_API_KEY set, an optional pass refines the parse and Smart match suggests real related artists. Without a key, Smart match uses a related-artist lookup for seed artists.",
  },
  {
    term: "Thin pools",
    detail:
      "When matching tracks cannot fill the requested size, Crate returns fewer tracks with a warning instead of unrelated filler.",
  },
  {
    term: "Previews",
    detail: "30-second previews play through Spotify's embed player.",
  },
];

const QUERY_GROUP_LABELS: Record<string, string> = {
  seed: "Seed artist",
  related: "Related artist",
  genre: "Genre filter",
  keyword: "Keyword",
  era: "Era slice",
  fallback: "Catalog fallback",
};

const SPOTIFY_REDIRECT_URI = `${publicOrigin}/api/auth/callback/spotify`;

export default async function LandingPage({
  searchParams,
}: {
  searchParams: Promise<{
    error?: string | string[];
    error_description?: string | string[];
    spotify_error?: string;
  }>;
}) {
  const session = await getSession();
  if (session) redirect("/dashboard");
  const params = await searchParams;
  const rawErrors = Array.isArray(params.error) ? params.error : params.error ? [params.error] : [];
  // `spotify_auth` was the old sentinel; keep old links working without
  // printing a fake error code.
  const errorCode = rawErrors.filter((code) => code !== "spotify_auth").at(-1);
  const errorDescription = Array.isArray(params.error_description)
    ? params.error_description[0]
    : params.error_description;
  const signInFailed = params.spotify_error !== undefined || rawErrors.length > 0;

  const sampleIntent = interpretHeuristic(SAMPLE_BRIEF);
  sampleIntent.summary = summarizeIntent(sampleIntent);
  const sampleQueries = planQueries(sampleIntent);
  const vetoes = [...sampleIntent.excludeKeywords, ...sampleIntent.excludeTags];

  return (
    <div className="mx-auto flex min-h-dvh max-w-6xl flex-col px-4 sm:px-6">
      <header className="flex h-16 items-center justify-between">
        <div className="flex items-center gap-2.5">
          <img src="/logo.svg" alt="" width={32} height={32} className="size-8" />
          <span className="text-base font-semibold tracking-tight">Crate</span>
        </div>
        <span className="hidden text-sm text-muted sm:block">Playlists from a sentence</span>
      </header>

      <main className="flex-1">
        <section className="grid items-start gap-10 pt-6 pb-12 lg:grid-cols-[1.05fr_0.95fr] lg:gap-16 lg:pt-12 lg:pb-20">
          <div className="max-w-xl">
            <p className="eyebrow">Spotify playlist creator</p>
            <h1 className="mt-4 text-display font-semibold tracking-[-0.02em] text-balance">
              A playlist from a sentence
            </h1>
            <p className="mt-3 text-base font-medium text-tone-accent">
              Get 10 to 200 tracks, tuned to it.
            </p>
            <p className="mt-5 max-w-lg text-lg leading-relaxed text-muted">
              Sign in with Spotify, describe the music in your own words, add a few tracks you
              already want, and review the generated list before anything is published.
            </p>

            <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
              <div className="w-full sm:w-64">
                {/* Absolute so a visitor who landed on http:// still starts
                    OAuth on the canonical https origin, where the Secure
                    state cookie is accepted. */}
                <SignInButton href={`${publicOrigin}/api/sign-in/spotify`} />
              </div>
              <a
                href="#how"
                className="inline-flex h-11 items-center justify-center gap-1.5 rounded-pill px-4 text-sm font-medium text-fg transition-colors duration-150 hover:bg-surface-2 motion-reduce:transition-none"
              >
                See how it works
                <ArrowRight className="size-4" aria-hidden="true" />
              </a>
            </div>

            {signInFailed ? (
              <div
                role="alert"
                className="mt-4 max-w-lg rounded-panel bg-danger/10 px-4 py-3 text-sm leading-relaxed text-danger"
              >
                <p>
                  Spotify sign-in did not complete
                  {errorCode ? ` (${errorCode})` : ""}. The Spotify app must register{" "}
                  <span className="font-mono break-all">{SPOTIFY_REDIRECT_URI}</span> exactly, and
                  your account must be on the app&apos;s{" "}
                  <span className="font-medium">User Management</span> list while the app is in
                  development mode.
                </p>
                {errorDescription ? (
                  <p className="mt-2 break-words font-mono text-xs">{errorDescription}</p>
                ) : null}
                <p className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs">
                  <a
                    href="https://developer.spotify.com/dashboard"
                    target="_blank"
                    rel="noreferrer"
                    className="font-medium underline underline-offset-2"
                  >
                    Open the Spotify dashboard
                  </a>
                  <a
                    href="/api/spotify/status"
                    className="font-medium underline underline-offset-2"
                  >
                    Check the deployed credentials
                  </a>
                </p>
              </div>
            ) : null}
          </div>

          <figure className="rounded-panel bg-surface p-5 sm:p-6">
            <figcaption className="text-xs font-medium text-muted">Example brief</figcaption>
            <blockquote className="mt-2 text-base leading-relaxed text-fg">
              “{SAMPLE_BRIEF}”
            </blockquote>

            <div className="mt-6">
              <p className="text-xs font-medium text-muted">Read as</p>
              <ul className="mt-2 flex flex-wrap gap-1.5">
                {sampleIntent.evidence.map((item, index) => (
                  <li key={`${item.kind}-${item.label}-${index}`}>
                    <span className="chip-accent">{item.label}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="mt-6">
              <p className="text-xs font-medium text-muted">
                Spotify searches ({sampleQueries.length})
              </p>
              <ol className="mt-2 space-y-1">
                {sampleQueries.map((plan) => (
                  <li
                    key={plan.q}
                    className="flex flex-wrap items-baseline gap-x-3 gap-y-1 rounded-control bg-bg-subtle px-3 py-2.5"
                  >
                    <code className="font-mono text-xs leading-relaxed text-tone-accent break-words">
                      {plan.q}
                    </code>
                    <span className="ml-auto text-xs text-muted">
                      {QUERY_GROUP_LABELS[plan.group] ?? plan.group}
                    </span>
                  </li>
                ))}
              </ol>
              {vetoes.length > 0 ? (
                <p className="mt-3 text-xs leading-relaxed text-muted">
                  Vetoed from results: <span className="text-fg">{vetoes.join(", ")}</span>
                </p>
              ) : null}
            </div>

            <p className="mt-6 text-xs leading-relaxed text-muted">
              Chips and queries come from Crate&apos;s deterministic parser reading this exact
              sentence.
            </p>
          </figure>
        </section>

        {!spotifyConfigured ? (
          <section
            aria-labelledby="setup-title"
            className="mb-12 rounded-panel bg-surface p-5 sm:p-6"
          >
            <h2 id="setup-title" className="text-lg font-semibold text-warn">
              Spotify credentials are not configured yet
            </h2>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted">
              Sign-in is wired, but it needs your own Spotify app. Full steps are in README.md; the
              short version:
            </p>
            <ol className="mt-4 grid list-decimal gap-2 pl-5 text-sm leading-relaxed text-fg marker:text-tone-accent sm:grid-cols-2">
              <li>
                Create an app at{" "}
                <span className="font-mono text-tone-accent">developer.spotify.com/dashboard</span>
              </li>
              <li>
                Set Website{" "}
                <span className="font-mono break-all text-tone-accent">{publicOrigin}</span> and
                APIs used <span className="font-medium">Web API</span>
              </li>
              <li>
                Add redirect URI{" "}
                <span className="font-mono break-all text-tone-accent">{SPOTIFY_REDIRECT_URI}</span>
              </li>
              <li>
                Put the Client ID and Secret in{" "}
                <span className="font-mono text-tone-accent">.env</span>, then restart the dev
                server
              </li>
              <li>
                Add your Spotify account under User Management; development mode caps it at 5
                allowlisted accounts
              </li>
            </ol>
          </section>
        ) : null}

        <section id="how" aria-labelledby="how-title" className="py-12 lg:py-16">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="eyebrow">How it works</p>
              <h2
                id="how-title"
                className="mt-2 text-display-sm font-semibold tracking-[-0.01em] text-balance"
              >
                Four steps, one playlist
              </h2>
            </div>
            <p className="max-w-sm text-sm leading-relaxed text-muted">
              Every step stays editable. Nothing reaches your Spotify account until you publish.
            </p>
          </div>

          <ol className="mt-8 space-y-6">
            {STEPS.map((step, index) => (
              <li
                key={step.title}
                className="grid gap-2 sm:grid-cols-[48px_160px_1fr] sm:items-baseline sm:gap-6"
              >
                <span className="font-mono text-sm text-tone-accent">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <h3 className="text-base font-medium">{step.title}</h3>
                <p className="max-w-2xl text-sm leading-relaxed text-muted">{step.body}</p>
              </li>
            ))}
          </ol>
        </section>

        <section
          aria-labelledby="limits-title"
          className="my-4 rounded-panel bg-tone-dark px-5 py-10 sm:px-8 lg:my-8 lg:px-12 lg:py-14"
        >
          <div className="grid gap-8 lg:grid-cols-[0.9fr_1.1fr] lg:gap-16">
            <div>
              <p className="eyebrow">Spotify&apos;s limits</p>
              <h2
                id="limits-title"
                className="mt-2 text-display-sm font-semibold tracking-[-0.01em] text-balance"
              >
                Search-driven by design
              </h2>
              <p className="mt-4 max-w-md text-base leading-relaxed text-fg/85">
                Spotify retired recommendations, related artists, and audio features for new apps.
                Crate only calls endpoints that still exist and says so when the pool is thin.
              </p>
            </div>

            <dl className="space-y-4">
              {LIMITS.map((limit) => (
                <div key={limit.term} className="grid gap-1 sm:grid-cols-[160px_1fr] sm:gap-6">
                  <dt className="text-sm font-medium text-tone-light">{limit.term}</dt>
                  <dd className="text-sm leading-relaxed text-fg/85">{limit.detail}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <section
          aria-labelledby="cta-title"
          className="flex flex-col gap-6 py-12 sm:flex-row sm:items-center sm:justify-between lg:py-16"
        >
          <div className="max-w-lg">
            <h2
              id="cta-title"
              className="text-display-sm font-semibold tracking-[-0.01em] text-balance"
            >
              Start with one sentence
            </h2>
            <p className="mt-3 text-base leading-relaxed text-muted">
              Sign in with Spotify, describe the sound, and review the tracklist before it reaches
              your account.
            </p>
          </div>
          <div className="w-full sm:w-64">
            <SignInButton href={`${publicOrigin}/api/sign-in/spotify`} />
          </div>
        </section>
      </main>

      <footer className="flex flex-col gap-2 py-6 text-xs leading-relaxed text-muted sm:flex-row sm:items-center sm:justify-between">
        <p>
          Built on the Spotify Web API with Better Auth. Uses Spotify search, not the retired
          recommendations endpoint.
        </p>
        <p>Crate is not affiliated with Spotify.</p>
      </footer>
    </div>
  );
}
