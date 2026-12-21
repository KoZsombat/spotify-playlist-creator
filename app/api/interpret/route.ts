import { NextResponse } from "next/server";
import { z } from "zod";
import { jsonError, parseJson } from "@/lib/http";
import { TRACK_ID } from "@/lib/music/generate-service";
import { interpretDescription } from "@/lib/music/interpret";
import { getTracks, SpotifyError } from "@/lib/spotify/client";
import { toHttpError } from "@/lib/spotify/provider";
import { getSpotifyAccessToken, requireUser } from "@/lib/session";

const bodySchema = z.object({
  description: z.string().trim().min(3).max(1200),
  seedIds: z.array(z.string().regex(TRACK_ID, "Invalid track id")).max(200).default([]),
});

export async function POST(request: Request) {
  try {
    const { description, seedIds } = await parseJson(request, bodySchema);
    const user = await requireUser();
    const seeds =
      seedIds.length > 0 ? await getTracks(await getSpotifyAccessToken(user.id), seedIds) : [];
    const result = await interpretDescription(description, {}, seeds);
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof SpotifyError) return jsonError(toHttpError(error));
    return jsonError(error);
  }
}
