import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));

const { PAGE_SIZE, readAll } = await import("./queries");

/** A fake table of `total` rows, served a page at a time like Supabase does. */
function table(total: number) {
  const calls: [number, number][] = [];
  const page = async (from: number, to: number) => {
    calls.push([from, to]);
    const last = Math.min(to, total - 1);
    const data = Array.from({ length: Math.max(0, last - from + 1) }, (_, i) => from + i);
    return { data, error: null };
  };
  return { page, calls };
}

describe("readAll", () => {
  it("keeps reading past Supabase's 1,000-row limit", async () => {
    const { page, calls } = table(2 * PAGE_SIZE + 5);
    const { data, error } = await readAll(page);
    expect(error).toBeNull();
    expect(data).toHaveLength(2 * PAGE_SIZE + 5);
    expect(new Set(data).size).toBe(data.length);
    expect(calls).toHaveLength(3);
  });

  it("stops after one request when everything fits", async () => {
    const { page, calls } = table(12);
    expect((await readAll(page)).data).toHaveLength(12);
    expect(calls).toHaveLength(1);
  });

  it("asks for one more page when the last one was exactly full", async () => {
    const { page, calls } = table(PAGE_SIZE);
    expect((await readAll(page)).data).toHaveLength(PAGE_SIZE);
    expect(calls).toHaveLength(2);
  });

  it("returns the error instead of a partial list looking complete", async () => {
    let n = 0;
    const result = await readAll(async () =>
      n++ === 0
        ? { data: Array(PAGE_SIZE).fill(0), error: null }
        : { data: null, error: { message: "boom" } },
    );
    expect(result.error?.message).toBe("boom");
  });
});
