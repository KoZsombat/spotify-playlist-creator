import { describe, expect, test } from "bun:test";
import type { SpotifyTrack } from "../spotify/types";
import type { Intent } from "../types";
import { expandSimilarArtists, resolveMatch } from "./similar";

function makeSeed(id: string, artistName: string, name = `seed track ${id}`): SpotifyTrack {
  return {
    id,
    name,
    uri: `spotify:track:${id}`,
    duration_ms: 180_000,
    explicit: false,
    artists: [{ id: `artist-${id}`, name: artistName }],
    album: { id: `album-${id}`, name: `album ${id}`, images: [] },
  };
}

function makeIntent(overrides: Partial<Intent> = {}): Intent {
  const base: Intent = {
    genres: ["shoegaze"],
    moods: ["dreamy"],
    occasions: [],
    languages: [],
    keywords: [],
    excludeKeywords: [],
    excludeTags: [],
    includeArtists: [],
    excludeArtists: [],
    energy: 0.5,
    popularityTarget: 50,
    yearRange: null,
    instrumental: false,
    explicitAllowed: false,
    maxPerArtist: 2,
    evidence: [],
    summary: "",
  };
  return { ...base, ...overrides };
}

function makeInput(overrides: Partial<Parameters<typeof expandSimilarArtists>[0]> = {}) {
  return {
    description: "dreamy shoegaze for late nights",
    intent: makeIntent(),
    seeds: [makeSeed("1", "Seed One")],
    ...overrides,
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function llmContent(artists: unknown): Response {
  return jsonResponse({
    choices: [{ message: { content: JSON.stringify({ artists }) } }],
  });
}

type FetchCall = { url: string; init?: RequestInit };

function recordingFetch(
  handler: (url: string, init?: RequestInit) => Response | Promise<Response>,
): { fetchImpl: typeof fetch; calls: FetchCall[] } {
  const calls: FetchCall[] = [];
  const fetchImpl = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    calls.push({ url, init });
    return handler(url, init);
  }) as unknown as typeof fetch;
  return { fetchImpl, calls };
}

describe("resolveMatch", () => {
  test("smart false returns none immediately and never calls fetch", async () => {
    let fetchCount = 0;
    const fetchImpl = (async () => {
      fetchCount++;
      throw new Error("fetch must not be called");
    }) as unknown as typeof fetch;

    const result = await resolveMatch(false, makeInput(), {
      fetchImpl,
      llmKey: "test-key",
    });

    expect(result).toEqual({ artists: [], source: "none" });
    expect(fetchCount).toBe(0);
  });
});

describe("expandSimilarArtists LLM path", () => {
  test("dedupes, trims, filters invalid/excluded/seed names and reports llm source", async () => {
    const { fetchImpl, calls } = recordingFetch(() =>
      llmContent([
        "Slowdive",
        " slowdive ",
        "Beach House",
        "",
        "X",
        "Seed One",
        "Excluded One",
        "Radiohead",
        "My Bloody Valentine",
        "Cocteau Twins",
        "Galaxie 500",
        "Ride",
      ]),
    );

    const result = await expandSimilarArtists(
      makeInput({
        intent: makeIntent({ excludeArtists: ["excluded one"] }),
      }),
      {
        fetchImpl,
        llmKey: "test-key",
        llmBaseUrl: "https://fake.llm.test/v1/",
        llmModel: "test-model",
      },
    );

    expect(result).toEqual({
      artists: [
        "Slowdive",
        "Beach House",
        "Radiohead",
        "My Bloody Valentine",
        "Cocteau Twins",
        "Galaxie 500",
        "Ride",
      ],
      source: "llm",
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe("https://fake.llm.test/v1/chat/completions");
    const init = calls[0]?.init;
    expect(init?.method).toBe("POST");
    const headers = new Headers(init?.headers);
    expect(headers.get("authorization")).toBe("Bearer test-key");
    expect(headers.get("content-type")).toBe("application/json");

    const body = JSON.parse(String(init?.body)) as {
      model: string;
      temperature: number;
      messages: { role: string; content: string }[];
    };
    expect(body.model).toBe("test-model");
    expect(body.temperature).toBe(0.2);
    const combined = body.messages.map((message) => message.content).join("\n");
    expect(combined).toContain("dreamy shoegaze for late nights");
    expect(combined).toContain("Seed One");
    expect(combined).toContain("shoegaze");
    expect(combined).toContain("excluded one");
    expect(combined.toLowerCase()).toContain("never invent track titles");
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  test("caps LLM artist results at ten", async () => {
    const names = Array.from({ length: 12 }, (_, index) => `Artist ${index + 1}`);
    const { fetchImpl } = recordingFetch(() => llmContent(names));

    const result = await expandSimilarArtists(makeInput(), {
      fetchImpl,
      llmKey: "test-key",
    });

    expect(result.source).toBe("llm");
    expect(result.artists).toEqual(names.slice(0, 10));
  });
});

describe("expandSimilarArtists Deezer fallback", () => {
  const deezerHandler = (url: string): Response => {
    if (url.startsWith("https://api.deezer.com/search/artist")) {
      const q = new URL(url).searchParams.get("q");
      if (q === "Seed One") return jsonResponse({ data: [{ id: 101 }] });
      if (q === "Seed Two") return jsonResponse({ data: [{ id: 202 }] });
      return jsonResponse({ data: [] });
    }
    if (url.includes("/artist/101/related")) {
      return jsonResponse({
        data: [
          { name: "Related A" },
          { name: "related a" },
          { name: "Related B" },
          { name: "Seed One" },
          { name: "Excluded One" },
        ],
      });
    }
    if (url.includes("/artist/202/related")) {
      return jsonResponse({
        data: [{ name: "Seed Two" }, { name: "Related C" }, { name: "Related D" }],
      });
    }
    throw new Error(`unexpected url ${url}`);
  };

  const llmFailureModes: Record<string, () => Response> = {
    status: () => new Response("nope", { status: 500 }),
    badJson: () => new Response("not json", { status: 200 }),
    schema: () =>
      jsonResponse({
        choices: [{ message: { content: JSON.stringify({ artists: "nope" }) } }],
      }),
    empty: () => llmContent([]),
    throws: () => {
      throw new Error("llm down");
    },
  };

  for (const [mode, fail] of Object.entries(llmFailureModes)) {
    test(`falls back to Deezer when LLM fails (${mode})`, async () => {
      const { fetchImpl, calls } = recordingFetch((url) => {
        if (url.includes("chat/completions")) return fail();
        return deezerHandler(url);
      });

      const result = await expandSimilarArtists(
        makeInput({
          intent: makeIntent({ excludeArtists: ["Excluded One"] }),
          seeds: [
            makeSeed("1", "Seed One"),
            makeSeed("2", "Seed One"),
            makeSeed("3", "Seed Two"),
          ],
        }),
        { fetchImpl, llmKey: "test-key" },
      );

      expect(result).toEqual({
        artists: ["Related A", "Related B", "Related C", "Related D"],
        source: "deezer",
      });

      const urls = calls.map((call) => call.url);
      expect(urls.some((url) => url.includes("chat/completions"))).toBe(true);
      const searches = urls.filter((url) => url.startsWith("https://api.deezer.com/search/artist"));
      expect(searches).toHaveLength(2);
      expect(searches.every((url) => url.includes("limit=1"))).toBe(true);
      const queried = searches
        .map((url) => new URL(url).searchParams.get("q"))
        .sort();
      expect(queried).toEqual(["Seed One", "Seed Two"]);
      expect(urls.some((url) => url.includes("/artist/101/related?limit=5"))).toBe(true);
      expect(urls.some((url) => url.includes("/artist/202/related?limit=5"))).toBe(true);
      for (const call of calls) {
        expect(call.init?.signal).toBeInstanceOf(AbortSignal);
      }
    });
  }

  test("skips the LLM when no key is provided and resolves Deezer directly", async () => {
    for (const llmKey of [null, "", "   "]) {
      const { fetchImpl, calls } = recordingFetch((url) => deezerHandler(url));
      const result = await expandSimilarArtists(
        makeInput({
          intent: makeIntent({ excludeArtists: ["Excluded One"] }),
          seeds: [makeSeed("1", "Seed One"), makeSeed("2", "Seed Two")],
        }),
        { fetchImpl, llmKey },
      );
      expect(result.source).toBe("deezer");
      expect(result.artists).toEqual(["Related A", "Related B", "Related C", "Related D"]);
      expect(calls.some((call) => call.url.includes("chat/completions"))).toBe(false);
      expect(calls.filter((call) => call.url.startsWith("https://api.deezer.com/"))).toHaveLength(4);
    }
  });

  test("no key and no seeds returns none with zero fetch calls", async () => {
    const { fetchImpl, calls } = recordingFetch(() => {
      throw new Error("should not be called");
    });
    const result = await expandSimilarArtists(makeInput({ seeds: [] }), {
      fetchImpl,
      llmKey: null,
    });
    expect(result).toEqual({ artists: [], source: "none" });
    expect(calls).toHaveLength(0);
  });

  test("caps Deezer related artists at ten across seed artists", async () => {
    const { fetchImpl } = recordingFetch((url) => {
      if (url.startsWith("https://api.deezer.com/search/artist")) {
        const q = new URL(url).searchParams.get("q") ?? "";
        const id = q === "Seed One" ? 1 : q === "Seed Two" ? 2 : 3;
        return jsonResponse({ data: [{ id }] });
      }
      const id = Number(url.match(/artist\/(\d+)\/related/)?.[1] ?? 0);
      return jsonResponse({
        data: Array.from({ length: 5 }, (_, index) => ({
          name: `Related ${id}-${index}`,
        })),
      });
    });

    const result = await expandSimilarArtists(
      makeInput({
        seeds: [
          makeSeed("1", "Seed One"),
          makeSeed("2", "Seed Two"),
          makeSeed("3", "Seed Three"),
        ],
      }),
      { fetchImpl, llmKey: null },
    );

    expect(result.source).toBe("deezer");
    expect(result.artists).toHaveLength(10);
    expect(new Set(result.artists.map((name) => name.toLowerCase())).size).toBe(10);
  });

  test("isolates per-artist Deezer failures", async () => {
    const { fetchImpl } = recordingFetch((url) => {
      if (url.startsWith("https://api.deezer.com/search/artist")) {
        const q = new URL(url).searchParams.get("q");
        if (q === "Seed Bad") throw new Error("search failed");
        if (q === "Seed NoHit") return new Response("fail", { status: 503 });
        return jsonResponse({ data: [{ id: 7 }] });
      }
      if (url.includes("/artist/7/related")) {
        return jsonResponse({ data: [{ name: "Good Related" }] });
      }
      throw new Error(`unexpected url ${url}`);
    });

    const result = await expandSimilarArtists(
      makeInput({
        seeds: [
          makeSeed("1", "Seed Bad"),
          makeSeed("2", "Seed NoHit"),
          makeSeed("3", "Seed Good"),
        ],
      }),
      { fetchImpl, llmKey: null },
    );

    expect(result).toEqual({ artists: ["Good Related"], source: "deezer" });
  });

  test("never throws when every Deezer request fails", async () => {
    const { fetchImpl } = recordingFetch(() => {
      throw new Error("network down");
    });
    const result = await expandSimilarArtists(makeInput(), { fetchImpl, llmKey: null });
    expect(result).toEqual({ artists: [], source: "none" });
  });

  test("LLM failure with no seed artists makes no Deezer calls", async () => {
    const { fetchImpl, calls } = recordingFetch((url) => {
      if (url.includes("chat/completions")) return new Response("nope", { status: 500 });
      throw new Error(`unexpected url ${url}`);
    });
    const result = await expandSimilarArtists(makeInput({ seeds: [] }), {
      fetchImpl,
      llmKey: "test-key",
    });
    expect(result).toEqual({ artists: [], source: "none" });
    expect(calls).toHaveLength(1);
  });
});
