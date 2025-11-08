import { RedisClient, type RedisOptions } from "bun";
import { Session } from "../../session";
import type { Store } from "..";
import type { Serializer } from "../types";

export interface BunRedisStoreOptions {
    /**
     * URL of the Redis store to connect to.
     */
    url?: string;

    /**
     * Additional options to pass to Bun's `RedisClient`.
     */
    connectionOptions?: RedisOptions;

    /**
     * Redis key prefix for sessions. Defaults to "session:".
     */
    prefix?: string;

    /**
     * Time to live for the session in seconds. Defaults to 86400 seconds (1 day).
     * Can be set to `null`, in which case the session will not expire.
     */
    ttl?: number | null;

    /**
     * A custom serializer to serialize session data into. Defaults to `JSON`.
     */
    serializer?: Serializer;
}

export class BunRedisStore implements Store {
    #redis: RedisClient;
    prefix: string;
    ttl: number | null;
    serializer: Serializer;

    constructor(options: BunRedisStoreOptions = {}) {
        this.#redis = new RedisClient(options.url, options.connectionOptions);
        this.prefix = options.prefix ?? "session:";
        this.ttl = options.ttl === undefined ? 86400 : options.ttl;
        this.serializer = options.serializer ?? JSON;
    }

    async destroy(sessionId: string): Promise<void> {
        await this.#redis.del(this.prefix + sessionId);
    }

    async get(sessionId: string): Promise<Session | null> {
        const value = await this.#redis.get(this.prefix + sessionId);

        if (value === null) {
            return null;
        }

        return new Session(sessionId, this, null, this.serializer.parse(value));
    }

    async set(sessionId: string, session: Session<any>): Promise<void> {
        const sessionData = session.data();
        const key = this.prefix + sessionId;
        const value = this.serializer.stringify(sessionData);
        const ttl = session.ttl ?? this.ttl;

        if (ttl === null) {
            await this.#redis.set(key, value);
        } else {
            await this.#redis.set(key, value, "EX", ttl);
        }
    }
}
