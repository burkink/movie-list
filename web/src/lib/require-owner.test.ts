import { beforeEach, describe, expect, it, vi } from "vitest";

const getSession = vi.fn();

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@/lib/auth", () => ({ auth: { api: { getSession } } }));

const { NotOwnerError, requireOwner } = await import("./require-owner");

describe("requireOwner", () => {
  beforeEach(() => {
    vi.stubEnv("OWNER_GITHUB_ID", "12345");
    getSession.mockReset();
  });

  it("returns the session for the Owner", async () => {
    const session = { user: { id: "u1", githubId: "12345" }, session: { id: "s1" } };
    getSession.mockResolvedValue(session);
    await expect(requireOwner()).resolves.toBe(session);
  });

  it("throws when nobody is logged in", async () => {
    getSession.mockResolvedValue(null);
    await expect(requireOwner()).rejects.toBeInstanceOf(NotOwnerError);
  });

  it("throws for any other user", async () => {
    getSession.mockResolvedValue({ user: { id: "u2", githubId: "999" }, session: { id: "s2" } });
    await expect(requireOwner()).rejects.toBeInstanceOf(NotOwnerError);
  });

  it("throws when OWNER_GITHUB_ID is missing", async () => {
    vi.stubEnv("OWNER_GITHUB_ID", "");
    getSession.mockResolvedValue({ user: { id: "u1", githubId: "12345" }, session: { id: "s1" } });
    await expect(requireOwner()).rejects.toBeInstanceOf(NotOwnerError);
  });
});
