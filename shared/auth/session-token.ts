import { jwtVerify, SignJWT } from "jose";

// A short-lived bearer credential the Enter dashboard mints from its session
// cookie, so the dashboard calls the public API like any other client instead
// of keeping cookie-only copies of the same routes. It acts as the account
// owner with no key restrictions, and names the session it came from, so
// signing out ends it with that session instead of leaving it valid.
export const SESSION_TOKEN_PREFIX = "sess_";
export const SESSION_TOKEN_TTL_SECONDS = 900;

const SESSION_TOKEN_ISSUER = "enter.pollinations.ai";
const SESSION_TOKEN_AUDIENCE = "pollinations-api";
const MAX_CLOCK_SKEW_SECONDS = 5;

function signingKey(secret: string) {
    return new TextEncoder().encode(`pollinations-session-token:v1\0${secret}`);
}

export type SessionTokenClaims = {
    userId: string;
    /** The better-auth session this token was minted from. */
    sessionId: string;
};

export async function signSessionToken(opts: {
    secret: string;
    userId: string;
    sessionId: string;
    now?: number;
}): Promise<string> {
    const issuedAt = opts.now ?? Math.floor(Date.now() / 1000);
    const token = await new SignJWT({ sid: opts.sessionId })
        .setProtectedHeader({ alg: "HS256", typ: "JWT" })
        .setIssuer(SESSION_TOKEN_ISSUER)
        .setAudience(SESSION_TOKEN_AUDIENCE)
        .setSubject(opts.userId)
        .setIssuedAt(issuedAt)
        .setExpirationTime(issuedAt + SESSION_TOKEN_TTL_SECONDS)
        .sign(signingKey(opts.secret));
    return `${SESSION_TOKEN_PREFIX}${token}`;
}

/**
 * Returns what a `sess_` token was minted for. Throws if it is invalid.
 * Callers check the prefix, then that the named session still exists.
 */
export async function verifySessionToken(
    token: string,
    secret: string,
): Promise<SessionTokenClaims> {
    const { payload } = await jwtVerify(
        token.slice(SESSION_TOKEN_PREFIX.length),
        signingKey(secret),
        {
            algorithms: ["HS256"],
            issuer: SESSION_TOKEN_ISSUER,
            audience: SESSION_TOKEN_AUDIENCE,
            clockTolerance: MAX_CLOCK_SKEW_SECONDS,
            typ: "JWT",
            requiredClaims: ["exp", "sub"],
        },
    );
    if (typeof payload.sub !== "string" || !payload.sub) {
        throw new Error("Invalid session token subject");
    }
    if (typeof payload.sid !== "string" || !payload.sid) {
        throw new Error("Invalid session token session");
    }
    return { userId: payload.sub, sessionId: payload.sid };
}
