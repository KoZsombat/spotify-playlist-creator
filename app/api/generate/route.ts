import { NextResponse } from "next/server";
import { jsonError, parseJson } from "@/lib/http";
import { generateRequestSchema, runGenerate } from "@/lib/music/generate-service";
import { interpretDescription } from "@/lib/music/interpret";
import { generateTracks } from "@/lib/music/generate";
import { resolveMatch } from "@/lib/music/similar";
import { getTracks, SpotifyError } from "@/lib/spotify/client";
import { toTrackDTO } from "@/lib/spotify/dto";
import { marketForIntent } from "@/lib/spotify/market";
import { spotifyTrackSource, requireSpotify, toHttpError } from "@/lib/spotify/provider";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(request: Request) {
  try {
    const body = await parseJson(request, generateRequestSchema);
    const { token } = await requireSpotify();

    const result = await runGenerate(body, {
      fetchTracks: (ids) => getTracks(token, ids),
      interpret: (description, seeds) => interpretDescription(description, {}, seeds),
      resolveMatch: (smart, input) => resolveMatch(smart, input),
      sourceFor: (intent) => spotifyTrackSource(marketForIntent(intent)),
      generate: generateTracks,
      toTrack: toTrackDTO,
    });

    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof SpotifyError) return jsonError(toHttpError(error));
    return jsonError(error);
  }
}
