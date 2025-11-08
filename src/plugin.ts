import Elysia, {
    Cookie,
    getSchemaValidator,
    t,
    ValidationError,
    type CookieOptions,
} from "elysia";
import type { TObject } from "@sinclair/typebox";
import { Session } from "./session";
import type { Store } from "./store";

export interface SessionOptions<
    TStore extends Store,
    Schema extends TObject | undefined = undefined,
> {
    /**
     * The session store implementation.
     */
    store: TStore;

    /**
     * Type strict validation for session data. Session data is validated at:
     * - session load time, for existing sessions
     * - session save time, if the session will be saved (see {@link alwaysSave} and {@link saveUninitialized})
     *
     * New sessions are not validated.
     */
    schema?: Schema;

    /**
     * The name of the session cookie.
     */
    name?: string;

    /**
     * The function used to generate the session ID.
     */
    generateSessionId?: () => string;

    /**
     * Force the session to be saved back to the store, even if it was never modified
     * during the request.
     */
    alwaysSave?: boolean;

    /**
     * Additional session cookie options. See [Elysia's cookie configuration](https://elysiajs.com/patterns/cookie.html#config)
     * for details.
     */
    cookieOptions?: Omit<CookieOptions, "value">;
}

export const DEFAULT_SESSION_COOKIE_NAME = "session";

export const session = <
    const TStore extends Store,
    const Schema extends TObject | undefined = undefined,
>({
    store,
    schema,
    name = DEFAULT_SESSION_COOKIE_NAME,
    generateSessionId = () => crypto.randomUUID(),
    alwaysSave = false,
    cookieOptions = {
        httpOnly: true,
        sameSite: "lax",
        secure: true,
        path: "/",
    },
}: SessionOptions<TStore, Schema>) => {
    type SessionProps = Schema extends TObject
        ? Schema["static"]
        : { [key: string]: unknown };
    const validator = schema ? getSchemaValidator(schema) : null;

    return new Elysia({
        name: "elysia-session",
        seed: {
            store,
            schema,
            name,
            generateSessionId,
            alwaysSave,
            cookieOptions,
        },
    })
        .guard({
            cookie: t.Cookie({
                [name]: t.Optional(t.String()),
            }),
        })
        .derive(async ({ cookie }) => {
            // typescript doesn't seem to understand this one
            const sessionCookie = cookie[name] as Cookie<string | undefined>;
            const session = sessionCookie.value
                ? await store.get(sessionCookie.value)
                : null;

            // if no session or session removed from store
            if (!sessionCookie.value || !session) {
                const sessionId = generateSessionId();

                sessionCookie.set(cookieOptions);

                return {
                    session: new Session<SessionProps>(
                        sessionId,
                        store,
                        sessionCookie,
                    ),
                    sessionId,
                    sessionStore: store,
                    sessionCookie,
                };
            }

            const sessionData = session.data();

            if (validator !== null && !validator.Check(sessionData)) {
                throw new ValidationError(
                    "session-load",
                    validator,
                    sessionData,
                );
            }

            // Assign the cookie, since sessions loaded from store won't have them
            session.cookie = sessionCookie;

            sessionCookie.set(cookieOptions);

            return {
                // we have already validated the session data above
                session: session as unknown as Session<SessionProps>,
                sessionId: sessionCookie.value,
                sessionStore: store,
                sessionCookie,
            };
        })
        .onAfterHandle(async ({ session, sessionId, sessionCookie }) => {
            const modified = session.isModified;
            const empty = session.isEmpty();

            // If it's an existing session, and the session has been cleared, destroy
            // the session
            if (sessionCookie.value && empty) {
                await store.destroy(sessionId);
                sessionCookie.remove();
            }

            // If the session has been modified (or alwaysSave is enabled), and
            // the session is not empty (or saveUninitialized is enabled),
            // store the session
            if ((modified || alwaysSave) && !empty) {
                const sessionData = session.data();

                if (validator !== null && !validator.Check(sessionData)) {
                    throw new ValidationError(
                        "session-save",
                        validator,
                        sessionData,
                    );
                }

                // Update session cookie first to allow stores to check the session's TTL
                sessionCookie.set({
                    ...cookieOptions,
                    value: sessionId,
                });

                await store.set(sessionId, session);
            }
        })
        .as("scoped");
};
