import Elysia, { t } from "elysia";
import { session, DEFAULT_SESSION_COOKIE_NAME } from "elysia-session";
import { BunSQLStore } from "elysia-session/store/bun";

new Elysia({
    cookie: {
        // Add a secret to sign cookies, ensuring that session cookies are not tampered with.
        secrets: "ミスラ・テルセーラ",
        sign: [DEFAULT_SESSION_COOKIE_NAME],
    },
})
    .use(
        session({
            // Configure a store for the session plugin. For this example,
            // just use an SQLite in-memory database.
            store: new BunSQLStore({
                sql: {
                    adapter: "sqlite",
                    filename: ":memory:",
                },
            }),
            // Add type-safe validation on session data. The top level must be an object
            // due to the key-value nature of the session object.
            schema: t.Object({
                count: t.Number(),
            }),
        }),
    )
    .get("/", async ({ session }) => {
        const count = session.get("count") ?? 0;

        session.set("count", count + 1);

        return `The current count is ${count}. Refresh the page to see it go up.`;
    })
    .get(
        "/nothing",
        () =>
            "Delete the current session cookie and refresh, and see that no new cookie has been set (since nothing is stored to the session).",
    )
    .get("/reset", async ({ session }) => {
        session.clear();
        return "The session cookie should have been removed.";
    })
    .get("/error", async ({ session }) => {
        // @ts-expect-error Demonstrating type-safe session data validation.
        session.set("count", "bogus");

        return "This message will never be seen.";
    })
    .listen(3000);
