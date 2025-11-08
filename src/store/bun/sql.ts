import { SQL } from "bun";
import { Session } from "../../session";
import type { Store } from "..";
import type { Serializer } from "../types";

interface SessionTableSchema {
    tableName: string;
    columnNames: {
        id: string;
        expiresAt: string;
        data: string;
    };
}

type SessionTableSchemaOptions = Partial<SessionTableSchema>;

export interface BunSQLStoreOptions {
    /**
     * The options for the Bun SQL client.
     */
    sql: SQL.Options;

    /**
     * The sessions table's schema.
     */
    schema?: SessionTableSchemaOptions;

    /**
     * Time to live for the session in seconds. Defaults to 86400 seconds (1 day).
     * Can be set to `null`, in which case the session will not expire.
     */
    ttl?: number | null;

    /**
     * How frequently expired sessions will be cleared in seconds. Defaults to 900 seconds.
     * Can be set to `null`, in which case expired sessions are not automatically cleared.
     */
    checkTtlInterval?: number | null;

    /**
     * A custom serializer to serialize session data into. Defaults to `JSON`.
     */
    serializer?: Serializer;
}

const DEFAULT_TABLE_NAME = "sessions" as const;
const DEFAULT_COLUMN_NAMES = {
    id: "id",
    expiresAt: "expires_at",
    data: "data",
} as const;

export class BunSQLStore implements Store {
    #sql: SQL;
    #adapter: string;
    #createSessionsTablePromise: Promise<void>;
    #deleteExpiredSessionsInterval: NodeJS.Timeout | null;

    schema: SessionTableSchema;
    ttl: number | null;
    #checkTtlInterval: number | null;
    serializer: Serializer;

    constructor(options: BunSQLStoreOptions) {
        this.schema = {
            tableName: options.schema?.tableName ?? DEFAULT_TABLE_NAME,
            columnNames: {
                id: options.schema?.columnNames?.id ?? DEFAULT_COLUMN_NAMES.id,
                expiresAt:
                    options.schema?.columnNames?.expiresAt ??
                    DEFAULT_COLUMN_NAMES.expiresAt,
                data:
                    options.schema?.columnNames?.data ??
                    DEFAULT_COLUMN_NAMES.data,
            },
        };
        this.ttl = options.ttl === undefined ? 86400 : options.ttl;
        this.serializer = options.serializer ?? JSON;

        this.#sql = new SQL(options.sql);
        this.#adapter = options.sql.adapter ?? "postgres";
        this.#createSessionsTablePromise = this.#createSessionsTable();

        // set this last and on the public setter so that it sets up
        // the expiry interval
        // but also set the private properties so that TS is happy
        this.#deleteExpiredSessionsInterval = null;
        this.#checkTtlInterval = null;
        this.checkTtlInterval =
            options.checkTtlInterval === undefined
                ? 900
                : options.checkTtlInterval;
    }

    async #createSessionsTable() {
        await this.#sql.connect();
        await this.#sql`
            CREATE TABLE IF NOT EXISTS ${this.#sql(this.schema.tableName)} (
                ${this.#sql(this.schema.columnNames.id)} VARCHAR(128) PRIMARY KEY,
                ${this.#sql(this.schema.columnNames.expiresAt)} BIGINT,
                ${this.#sql(this.schema.columnNames.data)} TEXT
            )
        `;
    }

    async #deleteExpiredSessions() {
        await this.#createSessionsTablePromise;
        await this.#sql`
            DELETE FROM ${this.#sql(this.schema.tableName)}
            WHERE ${this.#sql(this.schema.columnNames.expiresAt)} < ${Math.round(Date.now() / 1000)}
        `;
    }

    get checkTtlInterval() {
        return this.#checkTtlInterval;
    }

    set checkTtlInterval(value: number | null) {
        if (this.#deleteExpiredSessionsInterval !== null) {
            clearInterval(this.#deleteExpiredSessionsInterval);
            this.#deleteExpiredSessionsInterval = null;
        }

        this.#checkTtlInterval = value;

        if (value !== null) {
            this.#deleteExpiredSessionsInterval = setInterval(
                () => this.#deleteExpiredSessions(),
                value * 1000,
            );
        }
    }

    async destroy(sessionId: string): Promise<void> {
        await this.#createSessionsTablePromise;
        await this.#sql`
            DELETE FROM ${this.#sql(this.schema.tableName)}
            WHERE ${this.#sql(this.schema.columnNames.id)} = ${sessionId}
        `;
    }

    async get(sessionId: string): Promise<Session | null> {
        await this.#createSessionsTablePromise;
        const rows = await this.#sql`
            SELECT data
            FROM ${this.#sql(this.schema.tableName)}
            WHERE ${this.#sql(this.schema.columnNames.id)} = ${sessionId}
                AND ${this.#sql(this.schema.columnNames.expiresAt)} >= ${Math.round(Date.now() / 1000)}
        `.values();

        if (rows.length <= 0) {
            return null;
        }

        return new Session(
            sessionId,
            this,
            null,
            this.serializer.parse(rows[0][0]),
        );
    }

    async set(sessionId: string, session: Session<any>): Promise<void> {
        await this.#createSessionsTablePromise;

        const sessionData = session.data();
        const ttl = session.ttl ?? this.ttl;
        const expiry =
            ttl === null ? null : Math.round(Date.now() / 1000) + ttl;

        if (this.#adapter === "mysql" || this.#adapter === "mariadb") {
            await this.#sql`
                INSERT INTO ${this.#sql(this.schema.tableName)} VALUES
                    (${sessionId}, ${expiry}, ${this.serializer.stringify(sessionData)})
                ON DUPLICATE KEY UPDATE
                    ${this.#sql(this.schema.columnNames.expiresAt)} = VALUES(${this.#sql(this.schema.columnNames.expiresAt)}),
                    ${this.#sql(this.schema.columnNames.data)} = VALUES(${this.#sql(this.schema.columnNames.data)})
            `;
        } else {
            await this.#sql`
                INSERT INTO ${this.#sql(this.schema.tableName)} VALUES
                    (${sessionId}, ${expiry}, ${this.serializer.stringify(sessionData)})
                ON CONFLICT (${this.#sql(this.schema.columnNames.id)}) DO UPDATE SET
                    ${this.#sql(this.schema.columnNames.expiresAt)} = ${this.#sql(`excluded.${this.schema.columnNames.expiresAt}`)},
                    ${this.#sql(this.schema.columnNames.data)} = ${this.#sql(`excluded.${this.schema.columnNames.data}`)}
            `;
        }
    }
}
