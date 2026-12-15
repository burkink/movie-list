// Pure rules for "only the Owner may have an account". No Next.js or Better Auth imports,
// so they are unit-tested directly.

export const NOT_OWNER_ERROR = "not_owner";

type IncomingIdentity = {
  source: { method: string; oauth?: { providerId: string; profile?: Record<string, unknown> } };
};

/**
 * Better Auth `user.validateUserInfo`: runs before a user is created or linked, and on every
 * GitHub sign-in, with the raw GitHub profile. Anything that isn't the Owner's GitHub account
 * is refused, and with no OWNER_GITHUB_ID configured everyone is refused (fail closed).
 */
export function validateOwnerIdentity(ownerGithubId: string | undefined) {
  return ({ source }: IncomingIdentity) => {
    const githubId = source.method === "oauth" && source.oauth?.providerId === "github" ? source.oauth.profile?.id : undefined;
    if (ownerGithubId && githubId !== undefined && String(githubId) === ownerGithubId) return;
    return {
      error: NOT_OWNER_ERROR,
      errorDescription: "This site has a single account, and it belongs to its owner.",
    };
  };
}

export type SessionLike = { user: { githubId?: string | null } } | null | undefined;

export function isOwnerSession(session: SessionLike, ownerGithubId: string | undefined): boolean {
  return Boolean(ownerGithubId && session?.user.githubId && session.user.githubId === ownerGithubId);
}
