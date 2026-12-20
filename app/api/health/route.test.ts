import { afterAll, afterEach, beforeEach, describe, expect, mock, test } from "bun:test";
import * as dbModule from "../../../lib/db";

const originalDb = { ...dbModule };

const queryMock = mock(async (sql: string) => {
  void sql;
  return { rows: [] };
});

mock.module("../../../lib/db", () => ({
  ...originalDb,
  getPool: () => ({ query: queryMock }),
}));

// Dynamic import so the module mock above is applied before the route loads.
const { GET } = await import("./route");

afterAll(() => {
  mock.module("../../../lib/db", () => originalDb);
  mock.restore();
});

beforeEach(() => {
  queryMock.mockReset();
  queryMock.mockImplementation(async () => ({ rows: [] }));
});

afterEach(() => {
  mock.clearAllMocks();
});

describe("GET /api/health", () => {
  test("returns ok when the database answers", async () => {
    const response = await GET();

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    expect(queryMock).toHaveBeenCalledWith("SELECT 1");
    expect(queryMock).toHaveBeenCalledTimes(1);
  });

  test("returns 503 with the error message when the database is unreachable", async () => {
    queryMock.mockImplementation(async () => {
      throw new Error("connection refused");
    });

    const response = await GET();

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ ok: false, error: "connection refused" });
  });

  test("returns a generic 503 error for a non-Error failure", async () => {
    queryMock.mockImplementation(async () => {
      throw "offline";
    });

    const response = await GET();

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ ok: false, error: "database unreachable" });
  });
});
