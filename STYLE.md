# Style profile — Crate

## Product
- What it is, who uses it, device and frequency: Crate turns a free-text vibe and a few anchor tracks into a Spotify playlist for someone who already has a few songs and a sentence; signed-in desktop and mobile web, occasional use per playlist.
- Primary job / success signal: build a reviewed playlist of 10–200 tracks and publish it to the user's Spotify account; success is tracks that match the brief, or fewer tracks with an honest warning.
- Triage (existing site): wholesale rebuild-from-facts (old UI was generic dark bordered cards with gradients and glows); keep routes, accessible names, DTOs and Spotify write flow; no retention mechanics.
- Retention stance: none (no points, streaks, notifications, leaderboards or community).
- Differentiator / one idea: search-driven generation with hard era, clean and veto filters; the brief becomes field-filtered Spotify queries (`genre:`, `year:`, quoted phrases) instead of keyword guessing.
- Visitor 5-second job (see/do): see a real sentence become Spotify search queries, then continue with Spotify.
- Style source (verbatim): main colour keep Spotify green #1ED760; dark only; comfortable density; style "clean modern spotify like, no borders, no ai slop, no gradients, no shadows, no glowing, no dots"; references Linear, Vercel, Spotify desktop.
- Visual direction: clean modern Spotify-like restraint with Linear/Vercel density; one #1ED760 main, tonal green surfaces, system type, spacing and surface lightness instead of boxes or borders.
- Category conventions: playlist tools default to fake tracklists and feature cards; deliberately replaced with the real parser artifact, the numbered 4-step mechanism, and an honest Spotify API limits ledger (no fake stats, reviews or logos). Identity/logo/footer facts are present.
- Voice: sentence case, plain words, verb-first CTA, no exclamation marks, emojis or banned buzzwords; actions named by what they do.

## Real facts
| Fact | Source | Where |
|---|---|---|
| Sign in with Spotify; nothing written to Spotify until publish | README.md, lib/auth.ts, app/page.tsx | hero lead, closing CTA, review step |
| 4-step creator: Basics, Describe, Picks, Review | components/create/create-wizard.tsx, README.md | how-it-works ruled sequence |
| Configurable 10–200 tracks; publish adds at most 100 tracks per request | README.md, app/api/generate/route.ts | review step, limits ledger |
| 2 tracks per artist by default, relaxed only when the pool is thin | README.md, lib/music/planner.ts | review step, limits ledger |
| Search-driven: Spotify retired recommendations, related artists and audio features | README.md | hero artifact, limits ledger |
| Optional LLM refinement with `LLM_API_KEY`; silent fallback to deterministic parser | README.md, lib/music/interpret.ts | limits ledger, describe step |
| Smart match (on by default): expands brief + seed artists into related artists via the optional LLM or a keyless related-artist lookup, 4s per phase, never throws | README.md, lib/music/similar.ts, components/create/create-wizard.tsx | create review step, limits ledger |
| Clean/explicit and veto filters; moods and occasions never sent to search | README.md, lib/music/intent.ts, lib/music/planner.ts, lib/music/generate.ts | hero artifact, limits ledger |
| Spotify 30-second preview player via embed | components/track-player.tsx | limits ledger (Task 4 surfaces) |
| Crate is not affiliated with Spotify | app/page.tsx footer | footer |

## Composition plan
- Hero family: left-aligned typographic split hero with a real product artifact at the right fold (example brief → parsed chips → live Spotify queries); visitor 5s job is seeing a sentence become searches and continuing with Spotify; no fake dashboard.
- Argument order: brief-to-queries proof, four-step mechanism, honest Spotify API limits band, closing action, compact footer; no hero → feature cards → card grid.
- Section rhythm: asymmetric split hero; numbered open sequence; committed tone-dark band with split heading and fact ledger; split closing CTA plus compact footer.
- Shell decisions: landing is logo + wordmark header, left alignment, one hero CTA, fold lands with artifact beside CTA; app shell is an elevated top bar plus fixed mobile bottom tab bar (44px targets), no borders, blur or gradients.
- Signature move: the live parser ledger — the real sample brief is parsed at render into evidence chips and field-filtered Spotify queries, so the product mechanism is visible at the fold.
- Content objects → layout: the sample brief sentence and its parsed chips/query strings become the hero ledger; the 4 steps become numbered open rows; 10/100/200 limits become the tone-dark fact ledger.

## Tokens
- Main colour (user's pick): #1ED760.
- Derived (`palette.py --main "#1ED760" --tonal`, dark output): tone-light #BEDFCA, tone-dark #0B5225, tonal accent #87E8AA, main-hover #54DE85, main-subtle #143D23; neutrals bg #0D0F0E, surface #171918, surface-2 #1E211F, surface-3 #262A27, text #EFF0EF, muted #A4ADA7; status danger #F36871, warn #F0B44C, success #61D19D, info #68A4F3.
- Colour mode: tonal (Spotify hue kept; golden-angle's red accent would read as an error colour).
- Secondary colour role: tonal accent #87E8AA marks artifact data and chips; tone-dark #0B5225 fills the Spotify-limits band; tone-light #BEDFCA labels its rows. Main #1ED760 stays the only primary action, identity and focus colour; never a second CTA.
- Type: system sans stack plus system mono for queries and figures; comfortable sizes 12/14/16/20/24, display 32/48/64 (h1/h2 only); weights 400/500/600.
- Size preference: comfortable. Mode: dark only (`color-scheme: dark`; no light theme).
- Tokens live only in app/globals.css (`:root` values mapped in `@theme inline`); no raw hex in components; no remote fonts.

## Style lock
| Scale | Values |
|---|---|
| Spacing | 0, 4, 8, 12, 16, 24, 32, 48, 64, 96 (4px base) |
| Type | UI 12, 14, 16, 20, 24; display 32, 48, 64 |
| Weights | 400, 500, 600 |
| Radius (max four) | 0, control 8px, panel 16px, pill 9999px |
| Elevation | surface lightness steps (bg → surface → surface-2 → surface-3) and spacing; no borders, shadows, gradients, glows, blur or dot patterns |
| Motion | 150ms ease-out colour/background transitions only; no transforms or loops; `prefers-reduced-motion` instant |

## Stack
- Next.js 15 App Router, React 19, TypeScript strict, Tailwind v4, Bun; no new dependencies or external assets.
- Shared utility classes kept for Task 4: `card`, `btn`, `btn-primary`, `btn-ghost`, `btn-danger`, `btn-sm`, `input`, `select`, `chip`, `chip-accent`, `label`, `eyebrow`.
- Verify: `python3 /Users/zsombor/.agents/skills/product-ui/scripts/plan_check.py STYLE.md --new`; `bun run typecheck`; parent runs build and browser checks.

## Decisions log
| Decision | Options (recommended marked) | Tradeoffs (UX / risk / cost / technical) | Stakes | Chosen | Why others lost |
|---|---|---|---|---|---|
| Colour mode | tonal (recommended); golden-angle | tonal keeps the Spotify green family; golden-angle turns the complement red/orange and reads like an error state | decide carefully | tonal | golden-angle would fight the Spotify-like brief |
| Landing hero | live parser artifact (recommended); feature cards | needs live pure parser imports; shows real proof instead of a fake tracklist | clear answer | live parser artifact | hero → feature cards → card grid reads generic and was the old pattern |
| Mobile shell nav | fixed bottom tab bar (recommended); hamburger | consumes 64px of viewport but gives three 44px targets and visible current location | clear answer | bottom tab bar | hamburger hides core routes and shrinks targets |

## Open decisions
- none

## Terms
- Brief: the user's free-text description. Seed: an anchor track added in step 3. Field-filtered query: Spotify search using `genre:`, `artist:` or `year:`, plus quoted user phrases. Smart match / related artists are Task 2 engine terms, unchanged here.
