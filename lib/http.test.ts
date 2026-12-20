import { describe, expect, mock, test } from "bun:test";
import { z } from "zod";
// Load these before lib/music/engine.test.ts installs its partial module mocks in the
// shared Bun module registry; mock.module keeps export names that were already loaded.
import "./session";
import "./spotify/app-token";
import "./spotify/client";
import "./spotify/provider";
import { HttpError, jsonError, parseJson } from "./http";

const schema = z.object({
  description: z.string().min(3, "Describe the music first"),
});

function jsonRequest(body: string): Request {
  return new Request("http://localhost/api/test", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
  });
}

async function rejection(fn: () => Promise<unknown>): Promise<unknown> {
  try {
    await fn();
  } catch (error) {
    return error;
  }
  throw new Error("Expected the promise to reject");
}

describe("parseJson", () => {
  test("parses and validates a JSON body", async () => {
    const result = await parseJson(
      jsonRequest(JSON.stringify({ description: "rainy synthwave" })),
      schema,
    );
    expect(result).toEqual({ description: "rainy synthwave" });
  });

  test("rejects malformed JSON with a 400 HttpError", async () => {
    const error = await rejection(() => parseJson(jsonRequest("{not json"), schema));
    expect(error).toBeInstanceOf(HttpError);
    expect((error as HttpError).status).toBe(400);
    expect((error as HttpError).message).toBe("Expected a JSON body");
  });

  test("throws a ZodError on schema failure and jsonError maps it to 400", async () => {
    const error = await rejection(() =>
      parseJson(jsonRequest(JSON.stringify({ description: "no" })), schema),
    );
    expect(error).toBeInstanceOf(z.ZodError);

    const response = jsonError(error);
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: "description: Describe the music first",
    });
  });
});

describe("jsonError", () => {
  test("maps HttpError status and message", async () => {
    const response = jsonError(new HttpError(401, "Sign in with Spotify to continue"));
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "Sign in with Spotify to continue" });
  });

  test("maps ZodError to 400 with the first issue path and message", async () => {
    const parsed = z
      .object({
        description: z.string().min(3, "Describe the music first"),
        limit: z.number().int().min(10),
      })
      .safeParse({ description: "no", limit: 1 });
    if (parsed.success) throw new Error("Expected schema failure");

    const response = jsonError(parsed.error);
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: "description: Describe the music first",
    });
  });

  test("maps a root-level ZodError without a path to a generic message", async () => {
    const parsed = z.string().min(1, "Required").safeParse("");
    if (parsed.success) throw new Error("Expected schema failure");

    const response = jsonError(parsed.error);
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "Invalid request body" });
  });

  test("maps an unknown Error to 500 and logs it server-side", async () => {
    const originalError = console.error;
    const spy = mock(() => {});
    console.error = spy as unknown as typeof console.error;
    try {
      const error = new Error("boom");
      const response = jsonError(error);
      expect(response.status).toBe(500);
      expect(await response.json()).toEqual({ error: "boom" });
      expect(spy).toHaveBeenCalledWith("[api]", error);
    } finally {
      console.error = originalError;
    }
  });

  test("maps a non-Error value to a generic 500", async () => {
    const originalError = console.error;
    const spy = mock(() => {});
    console.error = spy as unknown as typeof console.error;
    try {
      const response = jsonError("unexpected");
      expect(response.status).toBe(500);
      expect(await response.json()).toEqual({ error: "Unexpected error" });
      expect(spy).toHaveBeenCalledWith("[api]", "unexpected");
    } finally {
      console.error = originalError;
    }
  });
});
