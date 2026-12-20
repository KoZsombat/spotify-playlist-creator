import { describe, expect, test } from "bun:test";
import { toPlaylistSummary, toTrackDTO } from "./dto";
import type { SpotifyTrack } from "./types";

const TRACK_ID = "A".repeat(22);

function makeTrack(overrides: Partial<SpotifyTrack> = {}): SpotifyTrack {
  return {
    id: TRACK_ID,
    name: "Night Drive",
    uri: `spotify:track:${TRACK_ID}`,
    duration_ms: 214_000,
    explicit: false,
    artists: [{ id: "artist-1", name: "Neon" }],
    album: {
      id: "album-1",
      name: "Midnight",
      release_date: "1986-07-14",
      images: [{ url: "https://img.example/cover", height: 640, width: 640 }],
    },
    external_urls: { spotify: `https://open.spotify.com/track/${TRACK_ID}` },
    ...overrides,
  };
}

describe("toTrackDTO", () => {
  test("maps a complete track", () => {
    const dto = toTrackDTO(
      makeTrack({
        explicit: true,
        duration_ms: 199_000,
        artists: [
          { id: "artist-1", name: "Neon" },
          { id: "artist-2", name: "Glow" },
        ],
      }),
    );

    expect(dto).toEqual({
      id: TRACK_ID,
      name: "Night Drive",
      artists: "Neon, Glow",
      artistIds: ["artist-1", "artist-2"],
      album: "Midnight",
      albumImage: "https://img.example/cover",
      durationMs: 199_000,
      explicit: true,
      year: 1986,
      url: `https://open.spotify.com/track/${TRACK_ID}`,
      uri: `spotify:track:${TRACK_ID}`,
    });
  });

  test("handles missing images and artists", () => {
    const dto = toTrackDTO(
      makeTrack({
        artists: [],
        album: {
          id: "album-1",
          name: "Midnight",
          release_date: "2024-01-01",
          images: [],
        },
      }),
    );

    expect(dto.artists).toBe("");
    expect(dto.artistIds).toEqual([]);
    expect(dto.albumImage).toBeNull();
    expect(dto.year).toBe(2024);
  });

  test("extracts the year from release_date and handles missing or invalid dates", () => {
    const base = makeTrack();

    expect(toTrackDTO({ ...base, album: { ...base.album, release_date: "1999-12-31" } }).year).toBe(
      1999,
    );
    expect(toTrackDTO({ ...base, album: { ...base.album, release_date: "2024" } }).year).toBe(2024);

    const missingDate = { ...base.album };
    delete missingDate.release_date;
    expect(toTrackDTO({ ...base, album: missingDate }).year).toBeNull();

    expect(
      toTrackDTO({ ...base, album: { ...base.album, release_date: "unknown" } }).year,
    ).toBeNull();
    expect(
      toTrackDTO({ ...base, album: { ...base.album, release_date: "1900-01-01" } }).year,
    ).toBeNull();
    expect(toTrackDTO({ ...base, album: { ...base.album, release_date: "1901-01-01" } }).year).toBe(
      1901,
    );
  });

  test("falls back to the canonical track URL when external_urls is absent or empty", () => {
    const track = makeTrack();
    const withoutUrls = { ...track };
    delete withoutUrls.external_urls;

    expect(toTrackDTO(withoutUrls).url).toBe(`https://open.spotify.com/track/${TRACK_ID}`);
    expect(toTrackDTO({ ...track, external_urls: {} }).url).toBe(
      `https://open.spotify.com/track/${TRACK_ID}`,
    );
    expect(
      toTrackDTO({
        ...track,
        external_urls: { spotify: "https://example.test/custom-track" },
      }).url,
    ).toBe("https://example.test/custom-track");
  });
});

describe("toPlaylistSummary", () => {
  test("maps a complete playlist", () => {
    expect(
      toPlaylistSummary({
        id: "P".repeat(22),
        name: "Road Trip",
        description: "synthwave for the highway",
        public: true,
        collaborative: false,
        owner: { display_name: "Owner" },
        images: [{ url: "https://img.example/playlist" }],
        external_urls: { spotify: "https://open.spotify.com/playlist/custom" },
        items: { total: 42 },
        tracks: { total: 99 },
      }),
    ).toEqual({
      id: "P".repeat(22),
      name: "Road Trip",
      description: "synthwave for the highway",
      isPublic: true,
      collaborative: false,
      trackCount: 42,
      ownerName: "Owner",
      image: "https://img.example/playlist",
      url: "https://open.spotify.com/playlist/custom",
    });
  });

  test("handles null fields and falls back to tracks total and canonical URL", () => {
    const id = "P".repeat(22);
    expect(
      toPlaylistSummary({
        id,
        name: "Empty",
        description: null,
        public: null,
        collaborative: true,
        owner: { display_name: null },
        images: null,
        items: null,
        tracks: { total: 7 },
      }),
    ).toEqual({
      id,
      name: "Empty",
      description: "",
      isPublic: false,
      collaborative: true,
      trackCount: 7,
      ownerName: "",
      image: null,
      url: `https://open.spotify.com/playlist/${id}`,
    });

    expect(
      toPlaylistSummary({
        id,
        name: "No Totals",
        description: null,
        public: false,
        collaborative: false,
        owner: { display_name: null },
        images: [],
      }).trackCount,
    ).toBe(0);
  });
});
