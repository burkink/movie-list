import { describe, expect, it } from "vitest";

import { isOwnerSession, NOT_OWNER_ERROR, validateOwnerIdentity } from "./owner-gate";

const github = (id: unknown) => ({ source: { method: "oauth", oauth: { providerId: "github", profile: { id } } } });

describe("validateOwnerIdentity", () => {
  const validate = validateOwnerIdentity("12345");

  it("lets the Owner's GitHub account through", () => {
    expect(validate(github(12345))).toBeUndefined();
  });

  it("refuses any other GitHub account with a friendly message", () => {
    const result = validate(github(999));
    expect(result?.error).toBe(NOT_OWNER_ERROR);
    expect(result?.errorDescription).toMatch(/owner/);
  });

  it("refuses identities from other providers or methods", () => {
    expect(validate({ source: { method: "oauth", oauth: { providerId: "google", profile: { id: 12345 } } } })).toBeDefined();
    expect(validate({ source: { method: "email-password" } })).toBeDefined();
    expect(validate({ source: { method: "oauth", oauth: { providerId: "github" } } })).toBeDefined();
  });

  it("refuses everyone when OWNER_GITHUB_ID is not configured", () => {
    expect(validateOwnerIdentity(undefined)(github(12345))).toBeDefined();
    expect(validateOwnerIdentity("")(github(""))).toBeDefined();
  });
});

describe("isOwnerSession", () => {
  it("matches only the Owner's GitHub id", () => {
    expect(isOwnerSession({ user: { githubId: "12345" } }, "12345")).toBe(true);
    expect(isOwnerSession({ user: { githubId: "999" } }, "12345")).toBe(false);
    expect(isOwnerSession({ user: { githubId: null } }, "12345")).toBe(false);
    expect(isOwnerSession(null, "12345")).toBe(false);
    expect(isOwnerSession({ user: { githubId: "12345" } }, undefined)).toBe(false);
  });
});
