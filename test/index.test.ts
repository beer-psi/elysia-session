import { describe, expect, it } from "bun:test";
import Elysia, { t } from "elysia";
import { DEFAULT_SESSION_COOKIE_NAME, session } from "../src";
import { BunSQLStore } from "../src/store/bun";
import { Cookie } from "bun";

describe("Session plugin", () => {
    const app = new Elysia()
        .use(
            session({
                store: new BunSQLStore({
                    sql: {
                        adapter: "sqlite",
                        filename: ":memory:",
                    },
                }),
                schema: t.Object({ name: t.String() }),
            }),
        )
        .post(
            "/session",
            ({ session, sessionId, body }) => {
                session.set("name", body.name);
                return sessionId;
            },
            {
                body: t.Object({ name: t.String() }),
            },
        )
        .get("/session", ({ session }) => session.data())
        .post("/session/clear", ({ session }) => session.clear());

    it("creates a session that can be retrieved on subsequent requests", async () => {
        const data = { name: "ミスラ・テルセーラ／新たなる希望" };

        const storeRequest = new Request(`http://localhost:8080/session`, {
            method: "POST",
            body: JSON.stringify(data),
            headers: {
                "content-type": "application/json",
            },
        });
        const storeResponse = await app.handle(storeRequest);
        const sessionId = await storeResponse.text();
        const setCookies = storeResponse.headers
            .getSetCookie()
            .map((c) => Cookie.parse(c));

        expect(setCookies).toBeArrayOfSize(1);

        const cookie = setCookies[0];

        expect(cookie.name).toBe(DEFAULT_SESSION_COOKIE_NAME);
        expect(cookie.value).toBe(sessionId);
        expect(cookie.httpOnly).toBeTrue();
        expect(cookie.sameSite).toBe("lax");
        expect(cookie.secure).toBeTrue();
        expect(cookie.path).toBe("/");
        expect(cookie.maxAge).toBeUndefined();

        const retrieveRequest = new Request(`http://localhost:8080/session`, {
            headers: {
                cookie: `${cookie.name}=${cookie.value}`,
            },
        });
        const retrieveResponse = await app.handle(retrieveRequest);
        const retrievedData = await retrieveResponse.json();

        expect(retrievedData).toEqual(data);
    });

    it("rejects invalid session tokens", async () => {
        const request = new Request(`http://localhost:8080/session`, {
            headers: {
                cookie: `${DEFAULT_SESSION_COOKIE_NAME}=bogus`,
            },
        });
        const response = await app.handle(request);
        const setCookies = response.headers.getSetCookie();

        expect(setCookies).toBeArrayOfSize(1);
        expect(setCookies[0]).toStartWith(`${DEFAULT_SESSION_COOKIE_NAME}=;`);
    });

    it("does not create a session if nothing is stored", async () => {
        const request = new Request(`http://localhost:8080/session`);
        const response = await app.handle(request);
        const setCookies = response.headers.getSetCookie();

        expect(setCookies).toBeArrayOfSize(0);
    });

    it("removes the session when cleared", async () => {
        const data = { name: "ミスラ・テルセーラ／新たなる希望" };

        const storeRequest = new Request(`http://localhost:8080/session`, {
            method: "POST",
            body: JSON.stringify(data),
            headers: {
                "content-type": "application/json",
            },
        });
        const storeResponse = await app.handle(storeRequest);
        const setCookies = storeResponse.headers
            .getSetCookie()
            .map((c) => Cookie.parse(c));

        expect(setCookies).toBeArrayOfSize(1);

        const cookie = setCookies[0];

        const clearRequest = new Request(
            `http://localhost:8080/session/clear`,
            {
                method: "POST",
                headers: {
                    cookie: `${cookie.name}=${cookie.value}`,
                },
            },
        );
        const clearResponse = await app.handle(clearRequest);
        const setCookies2 = clearResponse.headers.getSetCookie();

        expect(setCookies2).toBeArrayOfSize(1);
        expect(setCookies2[0]).toStartWith(`${DEFAULT_SESSION_COOKIE_NAME}=;`);
    });
});
