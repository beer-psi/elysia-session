import type { Session } from "../session";
export type { Serializer } from "./types";

export interface Store {
    /**
     * Destroys the session with the given session ID.
     */
    destroy(sessionId: string): Promise<void>;

    /**
     * Gets the session's data from the store given a session ID.
     */
    get(sessionId: string): Promise<Session | null>;

    /**
     * Upsert a session in the store given a session ID and the session.
     */
    set(sessionId: string, session: Session<any>): Promise<void>;
}
