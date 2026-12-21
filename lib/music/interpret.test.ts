import { afterEach, beforeEach, describe, expect, mock, test } from "bun:test";
import type { SpotifyTrack } from "../spotify/types";
import type { Intent } from "../types";
import { interpretHeuristic, summarizeIntent } from "./intent";
import { interpretDescription } from "./interpret";
import { extractJsonObject, interpretWithLLM } from "./llm";

type FetchCall = { url: string; init?: RequestInit };

function recordingFetch(
  handler: (url: string, init?: RequestInit) => Response | Promise<Response>,
): { fetchImpl: typeof fetch; calls: FetchCall[] } {
  const calls: FetchCall[] = [];
  const fetchImpl = (async (input: string | URL | Request, init?: RequestInit) => {
    const url =
      typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    calls.push({ url, init });
    return handler(url, init);
  }) as unknown as typeof fetch;
  return { fetchImpl, calls };
}

function throwingFetch(): { fetchImpl: typeof fetch; calls: FetchCall[] } {
  return recordingFetch(() => {
    throw new Error("fetch must not be called");
  });
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function llmResponse(content: string): Response {
  return jsonResponse({ choices: [{ message: { content } }] });
}

function heuristicResult(description: string): { intent: Intent; engine: "heuristic" } {
  const intent = interpretHeuristic(description);
  intent.summary = summarizeIntent(intent);
  return { intent, engine: "heuristic" };
}

const originalEnv = {
  key: process.env.LLM_API_KEY,
  baseUrl: process.env.LLM_BASE_URL,
  model: process.env.LLM_MODEL,
};

function restoreEnv(name: string, value: string | undefined): void {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}

beforeEach(() => {
  delete process.env.LLM_API_KEY;
  delete process.env.LLM_BASE_URL;
  delete process.env.LLM_MODEL;
});

afterEach(() => {
  restoreEnv("LLM_API_KEY", originalEnv.key);
  restoreEnv("LLM_BASE_URL", originalEnv.baseUrl);
  restoreEnv("LLM_MODEL", originalEnv.model);
  mock.restore();
});

describe("extractJsonObject", () => {
  test("extracts plain JSON objects", () => {
    expect(extractJsonObject('{"artists":["Slowdive"],"ok":true}')).toEqual({
      artists: ["Slowdive"],
      ok: true,
    });
  });

  test("extracts fenced JSON", () => {
    const content = ["```json", '{"genres":["synthwave"],"energy":0.7}', "```"].join("\n");
    expect(extractJsonObject(content)).toEqual({ genres: ["synthwave"], energy: 0.7 });
  });

  test("extracts a JSON object wrapped in prose and nested braces", () => {
    expect(extractJsonObject('Here you go: {"a":{"b":[1,2]}} — hope that helps')).toEqual({
      a: { b: [1, 2] },
    });
  });

  test("throws for empty, null-like, or object-less content", () => {
    expect(() => extractJsonObject("")).toThrow();
    expect(() => extractJsonObject("null")).toThrow();
    expect(() => extractJsonObject("no json here")).toThrow();
    expect(() => extractJsonObject("   ")).toThrow();
  });

  test("throws for malformed JSON inside braces", () => {
    expect(() => extractJsonObject('{"genres":}')).toThrow();
  });
});

describe("interpretDescription heuristic path", () => {
  test("uses the deterministic parser without a key and never calls fetch", async () => {
    const { fetchImpl, calls } = throwingFetch();

    const result = await interpretDescription(
      "chill lofi beats for studying, instrumental, 90s, clean",
      { fetchImpl },
    );

    expect(result.engine).toBe("heuristic");
    expect(result.intent.genres).toContain("lo-fi");
    expect(result.intent.moods).toContain("chill");
    expect(result.intent.occasions).toContain("study");
    expect(result.intent.instrumental).toBe(true);
    expect(result.intent.yearRange).toEqual([1990, 1999]);
    expect(result.intent.explicitAllowed).toBe(false);
    expect(result.intent.summary.length).toBeGreaterThan(0);
    expect(calls).toHaveLength(0);
  });

  test("treats a blank key as disabled and accepts an explicit null key override", async () => {
    process.env.LLM_API_KEY = "   ";
    const blank = throwingFetch();
    expect(
      (await interpretDescription("dreamy shoegaze", { fetchImpl: blank.fetchImpl })).engine,
    ).toBe("heuristic");
    expect(blank.calls).toHaveLength(0);

    process.env.LLM_API_KEY = "test-key";
    const overridden = throwingFetch();
    const result = await interpretDescription("dreamy shoegaze", {
      fetchImpl: overridden.fetchImpl,
      llmKey: null,
    });
    expect(result.engine).toBe("heuristic");
    expect(overridden.calls).toHaveLength(0);
  });

  test("skips the LLM for a blank description even with a key", async () => {
    process.env.LLM_API_KEY = "test-key";
    const { fetchImpl, calls } = throwingFetch();

    const result = await interpretDescription("   ", { fetchImpl });

    expect(result).toEqual(heuristicResult("   "));
    expect(result.engine).toBe("heuristic");
    expect(calls).toHaveLength(0);
  });

  test("interpretWithLLM returns null without a key and never fetches", async () => {
    const fallback = interpretHeuristic("dreamy shoegaze");
    const { fetchImpl, calls } = throwingFetch();

    expect(
      await interpretWithLLM("dreamy shoegaze", fallback, { fetchImpl, llmKey: null }),
    ).toBeNull();
    expect(calls).toHaveLength(0);
  });
});

describe("interpretDescription LLM path", () => {
  test("merges a valid LLM response over the heuristic result", async () => {
    const description = "rainy synthwave for a night drive, 80s only";
    const content = JSON.stringify({
      genres: ["synthwave", "darkwave"],
      moods: ["nostalgic"],
      occasions: [],
      languages: [],
      keywords: ["neon"],
      excludeKeywords: [],
      excludeGenres: ["rap"],
      includeArtists: [],
      excludeArtists: [],
      energy: 0.8,
      popularityTarget: 70,
      yearRange: [1980, 1989],
      instrumental: true,
      explicitAllowed: false,
    });
    const { fetchImpl, calls } = recordingFetch(() => llmResponse("```json\n" + content + "\n```"));

    const result = await interpretDescription(description, {
      fetchImpl,
      llmKey: "test-key",
      llmBaseUrl: "https://fake.llm.test/v1/",
      llmModel: "test-model",
    });

    expect(result.engine).toBe("llm");
    expect(result.intent.genres).toContain("synthwave");
    expect(result.intent.genres).toContain("darkwave");
    expect(
      result.intent.genres.filter((genre) => genre.toLowerCase() === "synthwave"),
    ).toHaveLength(1);
    expect(result.intent.moods).toContain("nostalgic");
    expect(result.intent.excludeTags).toContain("rap");
    expect(result.intent.keywords).toContain("neon");
    expect(result.intent.energy).toBe(0.8);
    expect(result.intent.popularityTarget).toBe(70);
    expect(result.intent.yearRange).toEqual([1980, 1989]);
    expect(result.intent.instrumental).toBe(true);
    expect(result.intent.explicitAllowed).toBe(false);
    expect(result.intent.summary.length).toBeGreaterThan(0);
    expect(result.intent.evidence).toContainEqual({ label: "darkwave", kind: "genre" });
    expect(result.intent.evidence).toContainEqual({ label: "nostalgic", kind: "mood" });
    expect(result.intent.evidence).toContainEqual({ label: "no rap", kind: "exclude" });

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
    const prompt = body.messages.map((message) => message.content).join("\n");
    expect(prompt).toContain(description);
    expect(prompt).toContain("Local parser baseline");
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  test("reads the key, base URL, and model from the environment when not injected", async () => {
    process.env.LLM_API_KEY = "env-key";
    process.env.LLM_BASE_URL = "https://env.llm.test/v1/";
    process.env.LLM_MODEL = "env-model";
    const { fetchImpl, calls } = recordingFetch(() =>
      llmResponse(JSON.stringify({ moods: ["calm"] })),
    );

    const result = await interpretDescription("dreamy shoegaze", { fetchImpl });

    expect(result.engine).toBe("llm");
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe("https://env.llm.test/v1/chat/completions");
    const headers = new Headers(calls[0]?.init?.headers);
    expect(headers.get("authorization")).toBe("Bearer env-key");
    const body = JSON.parse(String(calls[0]?.init?.body)) as { model: string };
    expect(body.model).toBe("env-model");
  });

  const failureModes: [string, () => Response | Promise<Response>][] = [
    [
      "network error",
      () => {
        throw new Error("network down");
      },
    ],
    ["non-ok response", () => new Response("nope", { status: 500 })],
    ["non-JSON body", () => new Response("not json", { status: 200 })],
    ["missing choices", () => jsonResponse({ choices: [] })],
    ["missing message content", () => jsonResponse({ choices: [{ message: {} }] })],
    ["object-less content", () => llmResponse("sorry, no json")],
    ["malformed JSON content", () => llmResponse('{"genres":}')],
    ["schema mismatch", () => llmResponse(JSON.stringify({ genres: "nope" }))],
  ];

  for (const [mode, fail] of failureModes) {
    test(`falls back to the heuristic result on ${mode}`, async () => {
      const description = "rainy synthwave for a night drive";
      const { fetchImpl, calls } = recordingFetch((url) => {
        if (!url.includes("chat/completions")) throw new Error(`unexpected url ${url}`);
        return fail();
      });

      const result = await interpretDescription(description, {
        fetchImpl,
        llmKey: "test-key",
      });

      expect(result).toEqual(heuristicResult(description));
      expect(result.engine).toBe("heuristic");
      expect(calls).toHaveLength(1);
    });
  }
});

describe("interpretDescription with picked tracks", () => {
  const seed: SpotifyTrack = {
    id: "A".repeat(22),
    name: "Midnight Drive",
    uri: `spotify:track:${"A".repeat(22)}`,
    duration_ms: 180_000,
    explicit: false,
    artists: [{ id: "artist-1", name: "Neon Artist" }],
    album: { id: "album-1", name: "Midnight", images: [] },
  };

  test("sends pick metadata to the LLM and maps pick tags with pick evidence", async () => {
    const content = JSON.stringify({
      genres: [],
      moods: [],
      occasions: [],
      languages: [],
      keywords: [],
      excludeKeywords: [],
      excludeGenres: [],
      includeArtists: [],
      excludeArtists: [],
      pickGenres: ["darkwave"],
      pickMoods: ["dreamy"],
      pickOccasions: ["night drive"],
      pickKeywords: ["neon"],
    });
    const { fetchImpl, calls } = recordingFetch(() => llmResponse(content));

    const result = await interpretDescription(
      "rainy synthwave for a night drive",
      { fetchImpl, llmKey: "test-key" },
      [seed],
    );

    expect(result.engine).toBe("llm");
    expect(result.intent.genres).toContain("darkwave");
    expect(result.intent.moods).toContain("dreamy");
    expect(result.intent.occasions).toContain("night drive");
    expect(result.intent.keywords).toContain("neon");
    expect(result.intent.evidence).toContainEqual({
      label: "darkwave",
      kind: "genre",
      source: "picks",
    });
    expect(result.intent.evidence).toContainEqual({
      label: "neon",
      kind: "keyword",
      source: "picks",
    });

    expect(calls).toHaveLength(1);
    const body = JSON.parse(String(calls[0]?.init?.body)) as {
      messages: { role: string; content: string }[];
    };
    const prompt = body.messages.map((message) => message.content).join("\n");
    expect(prompt).toContain("Midnight Drive");
    expect(prompt).toContain("Neon Artist");
    expect(prompt).toContain("pickGenres");
  });

  test("keeps local pick tags when the LLM call fails", async () => {
    const localSeed = {
      ...seed,
      name: "Chill Lo-fi Beats",
      album: { id: "album-1", name: "Study Rainy", images: [] },
    };
    const { fetchImpl } = recordingFetch(() => new Response("nope", { status: 500 }));

    const result = await interpretDescription(
      "late night coding",
      { fetchImpl, llmKey: "test-key" },
      [localSeed],
    );

    expect(result.engine).toBe("heuristic");
    expect(result.intent.genres).toContain("lo-fi");
    expect(result.intent.evidence).toContainEqual({
      label: "Neon Artist",
      kind: "seed",
      source: "picks",
    });
  });
});
