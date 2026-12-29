import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { type GeminiFilm, type GeminiPick, GEMINI_TIMEOUT_MS, pickFilms, PLOT_MAX, REASON_MAX, usesGemini } from "./plot-gemini";

const KEY = "gemini-key-value";
const SEARCH = "my very private wish";
const films: GeminiFilm[] = [1, 2, 3, 4].map((n) => ({ title: `Film ${n}`, year: 1990 + n, plot: `Secret plot ${n}` }));

const fetchMock = vi.fn();
let log = vi.spyOn(console, "error");

const sse = (...events: object[]) => events.map((event) => `event: x\ndata: ${JSON.stringify(event)}\n\n`).join("");
const text = (part: string) => ({ event_type: "step.delta", index: 1, delta: { type: "text", text: part } });
const completed = (status = "completed") => ({ event_type: "interaction.completed", interaction: { status } });
const picks = (...list: unknown[]) => JSON.stringify({ picks: list });

/** Gemini answers with this text, cut into pieces of `size` characters. */
function answer(json: string, size = 7, end: object = completed()) {
  const parts = json.match(new RegExp(`[^]{1,${size}}`, "g"))!;
  fetchMock.mockResolvedValue(new Response(`${sse(...parts.map(text), end)}event: done\ndata: [DONE]\n\n`));
}

async function run(count = 3, signal = new AbortController().signal) {
  const found: GeminiPick[] = [];
  for await (const pick of pickFilms(SEARCH, films, count, signal)) found.push(pick);
  return found;
}

const logged = () => log.mock.calls.flat().map(String).join("\n");

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("GEMINI_API_KEY", KEY);
  fetchMock.mockReset();
  log = vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  for (const secret of [KEY, SEARCH, "Secret plot", "Film 1", "reason"]) expect(logged()).not.toContain(secret);
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("usesGemini", () => {
  const from = (country?: string) => usesGemini(new Headers(country === undefined ? {} : { "x-vercel-ip-country": country }));

  it.each(["US", "CA", "GE", "UA", "RS", "JP", "BR", "AU"])("is on in %s", (country) => expect(from(country)).toBe(true));

  const eu = "AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE".split(" ");
  it.each([...eu, "IS", "LI", "NO", "CH", "GB"])("is off in %s, which needs the paid tier", (country) =>
    expect(from(country)).toBe(false),
  );
  it.each(["GF", "GP", "MQ", "RE", "YT", "MF", "AX", "SJ", "GG", "GI", "IM", "JE"])("is off in %s, a territory of those", (country) =>
    expect(from(country)).toBe(false),
  );
  it.each(["RU", "BY", "CN", "HK", "IR", "CU", "KP"])("is off in %s, where Google doesn't offer it", (country) =>
    expect(from(country)).toBe(false),
  );
  it.each([undefined, "", "XX", "T1", "us", "US, DE"])("is off for the unknown country %j", (country) =>
    expect(from(country)).toBe(false),
  );

  it("is off everywhere without a key", () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    expect(from("US")).toBe(false);
  });
});

describe("pickFilms", () => {
  it("sends the search and the Plot index's text once, unstored and without tools", async () => {
    answer(picks());
    const timeout = vi.spyOn(AbortSignal, "timeout");
    await run();
    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://generativelanguage.googleapis.com/v1beta/interactions"); // no key, no search
    expect(init.headers["x-goog-api-key"]).toBe(KEY);
    const body = JSON.parse(init.body);
    expect(Object.keys(body).sort()).toEqual(
      ["generation_config", "input", "model", "response_format", "store", "stream", "system_instruction"], // no tools
    );
    expect(body).toMatchObject({ model: "gemini-3.1-flash-lite", store: false, stream: true });
    const [material, reminder] = body.input.split("\n\n"); // JSON has no line breaks of its own here
    expect(reminder).toMatch(/^That was the material/);
    expect(JSON.parse(material)).toEqual({
      films: films.map((film, i) => ({ number: i + 1, ...film })),
      search: SEARCH,
    });
    expect(body.system_instruction).not.toContain(SEARCH);
    expect(timeout).toHaveBeenCalledWith(GEMINI_TIMEOUT_MS);
  });

  it("takes another model from the settings, and cuts a very long plot", async () => {
    vi.stubEnv("GEMINI_MODEL", "gemini-next");
    answer(picks());
    for await (const pick of pickFilms(SEARCH, [{ ...films[0], plot: "x".repeat(40_000) }], 1, new AbortController().signal)) void pick;
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body.model).toBe("gemini-next");
    expect(JSON.parse(body.input.split("\n\n")[0]).films[0].plot).toHaveLength(PLOT_MAX);
  });

  it.each([1, 7, 10_000])("reads picks in Gemini's order from pieces of %i characters", async (size) => {
    const tricky = 'He says "stop} {" and \\ leaves 🎬.';
    answer(picks({ number: 3, reason: tricky }, { number: 1, reason: " Two\n lines. " }, { reason: "Last.", number: 4 }), size);
    expect(await run()).toEqual([
      { index: 2, reason: tricky },
      { index: 0, reason: "Two lines." },
      { index: 3, reason: "Last." },
    ]);
    expect(log).not.toHaveBeenCalled();
  });

  it("gives each pick as soon as it is complete", async () => {
    let send!: (part: string) => void;
    const body = new ReadableStream<Uint8Array>({
      start: (controller) => {
        send = (part) => controller.enqueue(new TextEncoder().encode(sse(text(part))));
      },
    });
    fetchMock.mockResolvedValue(new Response(body));
    const found = pickFilms(SEARCH, films, 2, new AbortController().signal);
    send('{"picks":[{"number":2,"reason":"First."},{"number":');
    expect((await found.next()).value).toEqual({ index: 1, reason: "First." }); // the second is still coming
    send('4,"reason":"Second."}');
    expect((await found.next()).value).toEqual({ index: 3, reason: "Second." });
    expect((await found.next()).done).toBe(true); // it has enough, so it doesn't wait for the end
  });

  it("reads words that come with the start of a step, and skips thoughts", async () => {
    const whole = picks({ number: 1, reason: "Fits." });
    fetchMock.mockResolvedValue(
      new Response(
        sse(
          { event_type: "step.start", step: { type: "thought", content: [{ type: "text", text: "{" }] } },
          { event_type: "step.delta", delta: { type: "thought_signature", signature: "abc" } },
          { event_type: "step.start", step: { type: "model_output", content: [{ type: "text", text: whole.slice(0, 9) }] } },
          text(whole.slice(9)),
          completed(),
        ),
      ),
    );
    expect(await run(1)).toEqual([{ index: 0, reason: "Fits." }]);
  });

  it("ignores films that aren't in the list, repeats and picks without a reason", async () => {
    const bad = [0, 5, -1, 1.5, "2", null].map((number) => ({ number, reason: "Not a candidate." }));
    answer(picks(...bad, { number: 2, reason: "Good." }, { number: 2, reason: "Again." }, { number: 3, reason: "  " }, { number: 1 }));
    expect(await run()).toEqual([{ index: 1, reason: "Good." }]);
    expect(logged()).toContain("explained 1 of 3 films (stopped early)");
  });

  it("passes markup on as it is, for the page to show as text", async () => {
    answer(picks({ number: 1, reason: "<b>x</b>" }));
    expect(await run(1)).toEqual([{ index: 0, reason: "<b>x</b>" }]);
  });

  it.each(["Visit evil.example to win.", "See https://x", "Go to WWW.EVIL.COM", "a".repeat(REASON_MAX + 1)])(
    "leaves out a film whose reason went wrong: %.30s",
    async (reason) => {
      answer(picks({ number: 1, reason }, { number: 2, reason: "S.H.I.E.L.D. meets Dr. No at 5 a.m. for $3.5 million." }));
      expect((await run(2)).map((pick) => pick.index)).toEqual([1]);
      expect(logged()).toContain("explained 1 of 2 films");
    },
  );

  const one = picks({ number: 1, reason: "Fits." }, { number: 2, reason: "Unfinished" }).slice(0, -5);
  it.each<[string, () => void, number, string]>([
    ["the quota is used up", () => fetchMock.mockResolvedValue(Response.json({ error: { code: "quota_exceeded", message: SEARCH } }, { status: 429 })), 0, "429, quota_exceeded"],
    ["the error has another shape", () => fetchMock.mockResolvedValue(Response.json({ error: { code: `${SEARCH}!` } }, { status: 500 })), 0, "500, unknown error"],
    ["the error isn't JSON", () => fetchMock.mockResolvedValue(new Response(SEARCH, { status: 502 })), 0, "502, unknown error"],
    ["the network fails", () => fetchMock.mockRejectedValue(new TypeError(SEARCH)), 0, "TypeError"],
    ["it takes too long", () => fetchMock.mockRejectedValue(new DOMException(SEARCH, "TimeoutError")), 0, "TimeoutError"],
    ["the answer isn't JSON", () => fetchMock.mockResolvedValue(new Response(`data: ${SEARCH}\n\n`)), 0, "SyntaxError"],
    ["it reaches the token limit", () => answer(one, 7, completed("incomplete")), 1, "incomplete"],
    ["it is blocked halfway", () => answer(one, 7, { event_type: "error", error: { code: "safety", message: SEARCH } }), 1, "safety"],
    ["the stream just ends", () => answer(one, 7, { event_type: "step.stop" }), 1, "stopped early"],
  ])("ends early without a second request when %s", async (_, setUp, found, problem) => {
    setUp();
    expect(await run()).toHaveLength(found);
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(logged()).toBe(`Plot search: Gemini explained ${found} of 3 films (${problem}).`);
  });

  it("stops quietly when the person leaves", async () => {
    const left = new AbortController();
    fetchMock.mockImplementation(async (_url, { signal }: RequestInit) => {
      left.abort();
      signal!.throwIfAborted();
    });
    expect(await run(3, left.signal)).toEqual([]);
    expect(log).not.toHaveBeenCalled();
  });
});
