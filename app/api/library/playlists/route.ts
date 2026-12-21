import { NextResponse } from "next/server";
import { jsonError } from "@/lib/http";
import { accessiblePlaylists } from "@/lib/spotify/access";
import { getMe, getMyPlaylists, SpotifyError } from "@/lib/spotify/client";
import { toPlaylistSummary } from "@/lib/spotify/dto";
import { requireSpotify, toHttpError } from "@/lib/spotify/provider";

export const runtime = "nodejs";

export async function GET() {
  try {
    const { token } = await requireSpotify();
    const [me, page] = await Promise.all([getMe(token), getMyPlaylists(token, { limit: 50 })]);
    const usable = accessiblePlaylists(page.items, me.id);
    return NextResponse.json({
      playlists: usable.map(toPlaylistSummary),
      total: usable.length,
    });
  } catch (error) {
    if (error instanceof SpotifyError) return jsonError(toHttpError(error));
    return jsonError(error);
  }
}
