import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import type { Intent } from "../types";
import { marketForIntent } from "./market";

const BASE_INTENT: Intent = {
  genres: [],
  moods: [],
  occasions: [],
  languages: [],
  keywords: [],
  excludeKeywords: [],
  excludeTags: [],
  includeArtists: [],
  excludeArtists: [],
  energy: 0.5,
  popularityTarget: 55,
  yearRange: null,
  instrumental: false,
  explicitAllowed: true,
  maxPerArtist: 2,
  evidence: [],
  summary: "",
};

function intentWithLanguages(languages: string[]): Intent {
  return { ...BASE_INTENT, languages };
}

let originalMarket: string | undefined;

beforeEach(() => {
  originalMarket = process.env.SPOTIFY_MARKET;
  delete process.env.SPOTIFY_MARKET;
});

afterEach(() => {
  if (originalMarket === undefined) delete process.env.SPOTIFY_MARKET;
  else process.env.SPOTIFY_MARKET = originalMarket;
});

describe("marketForIntent", () => {
  const mappings: [string, string][] = [
    ["english", "US"],
    ["spanish", "ES"],
    ["korean", "KR"],
    ["japanese", "JP"],
    ["french", "FR"],
    ["german", "DE"],
    ["portuguese", "BR"],
    ["italian", "IT"],
    ["hindi", "IN"],
    ["arabic", "EG"],
    ["turkish", "TR"],
    ["dutch", "NL"],
    ["swedish", "SE"],
    ["polish", "PL"],
    ["russian", "RU"],
    ["hungarian", "HU"],
  ];

  for (const [language, market] of mappings) {
    test(`maps ${language} to ${market}`, () => {
      expect(marketForIntent(intentWithLanguages([language]))).toBe(market);
    });
  }

  test("matches language names case-insensitively", () => {
    expect(marketForIntent(intentWithLanguages(["SPANISH"]))).toBe("ES");
    expect(marketForIntent(intentWithLanguages(["Korean"]))).toBe("KR");
  });

  test("uses the first recognizable requested language", () => {
    expect(marketForIntent(intentWithLanguages(["unknown", "french", "spanish"]))).toBe("FR");
    expect(marketForIntent(intentWithLanguages(["unknown", "japanese"]))).toBe("JP");
  });

  test("falls back to SPOTIFY_MARKET uppercased or US when unset", () => {
    expect(marketForIntent(intentWithLanguages([]))).toBe("US");
    expect(marketForIntent(intentWithLanguages(["unknown"]))).toBe("US");

    process.env.SPOTIFY_MARKET = "gb";
    expect(marketForIntent(intentWithLanguages([]))).toBe("GB");

    process.env.SPOTIFY_MARKET = "de";
    expect(marketForIntent(intentWithLanguages(["unknown"]))).toBe("DE");
  });

  test("a known language overrides SPOTIFY_MARKET", () => {
    process.env.SPOTIFY_MARKET = "gb";
    expect(marketForIntent(intentWithLanguages(["korean"]))).toBe("KR");
  });
});
