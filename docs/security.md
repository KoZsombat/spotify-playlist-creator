# Security

Rules for secrets, auth, untrusted input and evidence in this repository.

## Secrets

- Never open, cat, grep, print or commit `.env`, `.env.prod` or any secret value; `.env` is
  gitignored. Agent tools must not read `*.pem`, `*.key`, `credentials*`.
- `BETTER_AUTH_SECRET`, `SPOTIFY_CLIENT_SECRET`, `LLM_API_KEY`, `DATABASE_URL` and Postgres
  passwords stay server-side. Docs, scripts and doctor output print key names and remediation
  only, never values.
- Tests and CI use non-secret stubs and injected fetch; no real credentials or network calls.

## Auth and sessions

- Better Auth with the Spotify social provider; scopes requested (in `lib/auth.ts`):
  `user-read-email`, `user-read-private`, `playlist-read-private`, `playlist-read-collaborative`,
  `playlist-modify-public`, `playlist-modify-private`, `user-library-read`.
- OAuth tokens are encrypted (`encryptOAuthTokens`) and read only through
  `auth.api.getAccessToken` (via `lib/session.ts`), never by querying `account.accessToken`
  directly. Every API route except `/api/auth/*`, `/api/sign-in/spotify`, `/api/spotify/status`
  and `/api/health` requires a session.
- `/api/sign-in/spotify` starts Better Auth's Spotify OAuth server-side and forwards its state/PKCE
  cookies; `onAPIError.errorURL` sends callback failures to `/?spotify_error=1`.
- Spotify may omit `email` from `/v1/me` for accounts without one; `mapProfileToUser` in
  `lib/auth.ts` maps those profiles to `spotify-<spotifyUserId>@users.crate.invalid` so Better Auth
  does not reject the callback with `email_not_found`. The `.invalid` address is non-deliverable
  and unique per Spotify account; account identity still comes from the Spotify profile id.
- `/api/spotify/status` is a public diagnostic: it returns deployed Client ID (not secret),
  redirect URI, credential validity, the last OAuth callback status/location (never codes or
  tokens) and the caller's own session id/email only when their session cookie is present; the
  credential check is cached 60s and the issued token is discarded.
- Wizard drafts in browser `localStorage` hold playlist content only (basics, brief, picks,
  generated tracks), never tokens or secrets, and clear on publish/reset.
- `app/(app)/layout.tsx` redirects signed-out users to `/`; API routes use `requireUser()` /
  `requireSpotify()`.
- `BETTER_AUTH_URL` must match the public origin exactly (OAuth callback, trusted origin,
  secure cookies). Never add Cloudflare Access to the app hostname.

## Input validation

- Every JSON route body is parsed through zod with `parseJson` (`lib/http.ts`) and a route
  schema (e.g. `generateRequestSchema`, create/patch/append schemas). Invalid JSON → 400;
  schema issues → 400 with the field path; unknown errors → 500 with message logged server-side.
- Track/playlist IDs are validated as 22-char Spotify IDs; limits are bounded (10–200 tracks,
  up to 200 picks/IDs, description ≤ 1200 chars).
- User-supplied text reaches search only through cleaned, quoted field filters (`cleanQueryText`
  strips quotes, backslashes, newlines and tabs).

## Outbound calls and degradation

- Spotify client: retries dropped requests and rate limits, 5-minute in-memory search cache,
  explicit `QUOTA_EXCEEDED` message, 401/403 remediation messages, and empty 2xx bodies (such as
  `DELETE /me/library` returning 200) parse as `undefined`; `SpotifyError` mapped to HTTP via
  `toHttpError`.
- LLM interpretation, pick-tag analysis and Smart match have failure isolation: missing key,
  timeout, bad JSON or schema mismatch silently fall back to the deterministic parser / local
  pick tags / Deezer / `none`. Pick analysis sends at most the first 40 picks' name, artists and
  album to the configured LLM and never sends Spotify tokens.
- Smart match phases use `AbortSignal.timeout(4000)` each; requests never throw to the caller.
- No retries or blanket catch-alls beyond these documented boundaries.

## Evidence redaction

- Evidence/screenshots use synthetic test users only. No emails, cookies, session tokens, access
  tokens, client secrets, API keys or real user data in captured output.
- Any mocked response or injected fixture must be labeled as mocked; never present fake data as
  live proof.
- Finished-loop evidence is stripped from the tree; git history keeps it.

## Dependency audit

Run `bun audit` (Bun 1.4.2 installed here; supports `--json` and `--audit-level`). It is not wired
into `verify.sh`; run it when changing dependencies and report findings before merging.

## Incident path

If a secret is exposed or committed: stop and do not push, remove it from the working tree and
history as appropriate, rotate the credential at its provider (Spotify dashboard, LLM provider,
Postgres, or regenerate `BETTER_AUTH_SECRET`), and record the lesson as a gate in
`docs/mistakes.md`. Report to the user before any history rewrite or push.
