import type { Cookie } from "elysia";
import type { Store } from "./store";

type Entries<T> = { [K in keyof T]: [K, T[K]] }[keyof T];

export class Session<
    Props extends { [key: string]: unknown } = { [key: string]: unknown },
> {
    id: string;
    cookie: Cookie<string | undefined> | null;
    #store: Store;
    #data: Props;
    #isModified: boolean;

    constructor(
        id: string,
        store: Store,
        cookie: Cookie<string | undefined> | null,
        data?: Props,
    ) {
        this.id = id;
        this.cookie = cookie;
        this.#store = store;
        this.#isModified = false;

        if (data) {
            this.#data = data;
        } else {
            this.#data = {} as Props;
        }
    }

    /**
     * @returns A clone of the session's data.
     */
    data() {
        return structuredClone(this.#data);
    }

    /**
     * Whether the session has been modified.
     */
    get isModified() {
        return this.#isModified;
    }

    /**
     * Force the session to think it's modified, for instance when editing nested objects.
     */
    forceModified() {
        this.#isModified = true;
    }

    /**
     * Returns the time-to-live of the session in seconds, based on the cookie.
     * Returns `null` if the TTL cannot be determined (missing cookie
     * or no Max-Age/Expires attributes).
     *
     * Mostly useful for session store implementations.
     */
    get ttl() {
        if (!this.cookie) {
            return null;
        }

        if (this.cookie.maxAge !== undefined) {
            return this.cookie.maxAge;
        }

        if (this.cookie.expires !== undefined) {
            return Math.ceil(
                (this.cookie.expires.valueOf() - Date.now()) / 1000,
            );
        }

        return null;
    }

    /**
     * Saves the session to the store.
     *
     * Note that this method is generally not needed and is reserved for situations
     * where the session store must be updated during the request.
     */
    async save() {
        await this.#store.set(this.id, this);
    }

    /**
     * @returns true if there's no data in the session
     */
    isEmpty() {
        return Object.keys(this.#data).length === 0;
    }

    /**
     * Remove all data from this session.
     */
    clear() {
        this.#data = {} as Props;
        this.#isModified = true;
    }

    /**
     * Remove the entry specified by the key from this session.
     * @param key The key of the entry to remove from the session.
     * @returns true if an entry in the session has been removed successfully,
     * false if the key is not found in the session.
     * @note The session is only considered to have been modified if the
     * key was removed successfully.
     */
    delete(key: keyof Props): boolean {
        if (this.has(key)) {
            delete this.#data[key];
            this.#isModified = true;
            return true;
        }

        return false;
    }

    /**
     * Returns all session data entries as an array of `[key, value]` pairs.
     */
    entries(): Array<Entries<Props>> {
        // @ts-expect-error TypeScript isn't smart enough.
        return Object.entries(this.#data);
    }

    /**
     * Returns all keys in the session data.
     */
    keys(): Array<keyof Props> {
        return Object.keys(this.#data);
    }

    /**
     * Returns all values in the session data.
     */
    values(): Array<Props[keyof Props]> {
        // @ts-expect-error TypeScript isn't smart enough.
        return Object.values(this.#data);
    }

    [Symbol.iterator](): Iterator<Entries<Props>> {
        // @ts-expect-error TypeScript isn't smart enough.
        return Object.entries(this.#data)[Symbol.iterator]();
    }

    /**
     * Returns the value corresponding to the key in this session,
     * or `undefined` if there is none. Returns the same reference
     * that was originally stored.
     * @param key The key of the value to return from the session.
     * @returns The value associated with the specified key in the session.
     * If the key can't be found, `undefined` is returned.
     */
    get<K extends keyof Props>(key: K): Props[K] | undefined {
        return this.#data[key];
    }

    /**
     * Returns a boolean indicating whether an entry with the specified key exists
     * in this session or not.
     * @param key The key of the entry to test for presence in the session.
     * @returns true if an entry with the specified key exists in the session, false
     * if not.
     */
    has(key: keyof Props): boolean {
        return this.#data[key] !== undefined;
    }

    /**
     * Adds a new entry with the specified key and value to the session's data, or update
     * an existing entry if the key already exists.
     * @param key The key of the entry to add to or modify.
     * @param value The value of the entry to add to or modify.
     */
    set<K extends keyof Props>(key: K, value: Props[K]) {
        this.#data[key] = value;
        this.#isModified = true;
    }
}
