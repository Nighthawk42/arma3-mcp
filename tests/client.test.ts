/** A blocked page must cost that page only; a blocked client must stop the run. */
import { describe, expect, it, vi } from "vitest";
import { WikiClient } from "../src/wiki/client.js";

/** A wiki that answers 403 to any request naming a title `isBlocked` matches. */
function clientFor(isBlocked: (title: string) => boolean, status = 403) {
  const fetchFn = (async (url: string) => {
    const titles = new URL(url).searchParams.get("titles")!.split("|");
    if (titles.some(isBlocked)) return new Response("", { status });
    const pages = titles.map((title) => ({ title, revisions: [] }));
    return new Response(JSON.stringify({ query: { pages } }));
  }) as unknown as typeof fetch;
  return new WikiClient({ minIntervalMs: 0, maxRetries: 2, fetchFn });
}

describe("fetchResilient", () => {
  const titles = ["a", "b", "c", "d", "e"];

  it("keeps every page but the blocked ones", async () => {
    const client = clientFor((t) => t === "b" || t === "e");
    const { pages, refused } = await client.fetchResilient(titles, { retry: false });
    expect(pages.map((p) => p.title)).toEqual(["a", "c", "d"]);
    expect(refused).toEqual(["b", "e"]);
  });

  it("does not report pages as refused when the failure is not a 403", async () => {
    const client = clientFor((t) => t === "b", 500);
    await expect(client.fetchResilient(titles, { retry: false })).rejects.toThrow(/failed after/);
  });

  it("throws when ordinary pages are refused too", async () => {
    const client = clientFor(() => true);
    // The canary is retried with real backoff, so fake the clock.
    vi.useFakeTimers();
    try {
      const run = expect(client.fetchResilient(titles, { retry: false })).rejects.toThrow(/HTTP 403/);
      await vi.runAllTimersAsync();
      await run;
    } finally {
      vi.useRealTimers();
    }
  });
});
