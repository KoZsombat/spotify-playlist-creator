import { afterAll, describe, expect, test } from "bun:test";

const ENV_KEYS = [
  "BETTER_AUTH_SECRET",
  "BETTER_AUTH_URL",
  "SPOTIFY_CLIENT_ID",
  "SPOTIFY_CLIENT_SECRET",
] as const;
const originalEnv = new Map(ENV_KEYS.map((key) => [key, process.env[key]]));

process.env.BETTER_AUTH_SECRET = "test-secret-0123456789abcdef0123456789abcdef";
process.env.BETTER_AUTH_URL = "http://127.0.0.1:3000";
process.env.SPOTIFY_CLIENT_ID = "test-client-id";
process.env.SPOTIFY_CLIENT_SECRET = "test-client-secret";

// Dynamic import after env stubs: lib/auth reads provider settings and the
// Better Auth secret at module evaluation time.
const { getAuth } = await import("./auth");

const originalFetch = globalThis.fetch;

afterAll(() => {
  globalThis.fetch = originalFetch;
  for (const key of ENV_KEYS) {
    const value = originalEnv.get(key);
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

async function spotifyUserInfo(profile: Record<string, unknown>) {
  globalThis.fetch = Object.assign(
    async () =>
      new Response(JSON.stringify(profile), {
        headers: { "content-type": "application/json" },
      }),
    { preconnect: originalFetch.preconnect },
  );

  const { socialProviders } = await getAuth().$context;
  const provider = socialProviders.find((candidate) => candidate.id === "spotify");
  if (!provider) throw new Error("Spotify provider missing from auth context");
  return provider.getUserInfo({ accessToken: "test-access-token" });
}

describe("Spotify OAuth email mapping", () => {
  test("uses the Spotify email when the profile provides one", async () => {
    const info = await spotifyUserInfo({
      id: "spotify-user-1",
      display_name: "Listener",
      email: "listener@example.com",
      images: [],
    });
    expect(info?.user.email).toBe("listener@example.com");
  });

  test("falls back to a unique non-deliverable email when Spotify omits it", async () => {
    const info = await spotifyUserInfo({
      id: "spotify-user-2",
      display_name: "Listener",
      images: [],
    });
    expect(info?.user.email).toBe("spotify-spotify-user-2@users.crate.invalid");
  });

  test("treats a blank Spotify email as missing", async () => {
    const info = await spotifyUserInfo({
      id: "spotify-user-3",
      display_name: "Listener",
      email: "   ",
      images: [],
    });
    expect(info?.user.email).toBe("spotify-spotify-user-3@users.crate.invalid");
  });
});
