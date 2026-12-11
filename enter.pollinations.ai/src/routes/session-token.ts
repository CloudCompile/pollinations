import {
    SESSION_TOKEN_TTL_SECONDS,
    signSessionToken,
} from "@shared/auth/session-token.ts";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import type { Env } from "../env.ts";
import { accountRateLimit, auth } from "../middleware/auth.ts";

/**
 * Exchanges the dashboard's session cookie for a short-lived bearer token, so
 * the dashboard uses the same account API that apps call with their keys
 * through gen.pollinations.ai/account.
 */
export const sessionTokenRoutes = new Hono<Env>()
    .use(auth({ allowSessionCookie: true, allowApiKey: false }))
    .use(accountRateLimit)
    .post("/", async (c) => {
        const user = c.var.auth.requireUser();
        const session = c.var.auth.session;
        // Only a cookie request reaches here, and it names its session.
        if (!session) {
            throw new HTTPException(401, {
                message: "Sign in to get a session token.",
            });
        }
        const token = await signSessionToken({
            secret: c.env.BETTER_AUTH_SECRET,
            userId: user.id,
            sessionId: session.id,
        });
        return c.json({ token, expiresIn: SESSION_TOKEN_TTL_SECONDS });
    });
