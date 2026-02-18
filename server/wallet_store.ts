import * as crypto from "crypto";
import nacl from "tweetnacl";
import bs58 from "bs58";

/**
 * WalletRecord holds the derived keypair and session metadata for one player.
 * The private key NEVER leaves this process — only the public key is exposed.
 */
export interface WalletRecord {
    publicKey: string;          // base58 Solana public key
    secretKey: Uint8Array;      // 64-byte ed25519 secret key (kept server-side)
    clientSalt: string;         // the salt the client originally provided
    sessionToken: string;       // opaque bearer token returned to the client
    createdAt: number;          // unix ms
    lastSeenAt: number;         // unix ms — updated on every authenticated call
}

/**
 * LoginResponse is the shape returned to the GML client.
 * It intentionally contains NO private key material.
 */
export interface LoginResponse {
    publicKey: string;
    sessionToken: string;
    createdAt: number;
    network: string;
}

/**
 * WalletStore manages deterministic wallet derivation and session lifecycle.
 *
 * Derivation strategy:
 *   seed = HKDF-SHA256(ikm = MASTER_SECRET, salt = clientSalt, info = "game-protocol-v1")
 *   keypair = nacl.sign.keyPair.fromSeed(seed[0..31])
 *
 * This means:
 *  - The same (masterSecret, clientSalt) always produces the same keypair.
 *  - The client controls the salt → they can reproduce the public key offline for verification.
 *  - The server controls the master secret → private keys never leave the server.
 *  - Rotating the master secret invalidates all derived wallets (useful for key rotation).
 */
export class WalletStore {
    // sessionToken → WalletRecord
    private sessions = new Map<string, WalletRecord>();
    // publicKey → WalletRecord  (for fast lookup by pubkey)
    private byPublicKey = new Map<string, WalletRecord>();

    private readonly masterSecret: Buffer;
    private readonly sessionTtlMs: number;
    private readonly network: string;

    constructor(opts: {
        masterSecret: string;   // hex or base64 — loaded from env
        sessionTtlMs?: number;  // default 24 h
        network?: string;       // "devnet" | "mainnet-beta" | "localnet"
    }) {
        if (!opts.masterSecret || opts.masterSecret.length < 32) {
            throw new Error("MASTER_SECRET must be at least 32 characters");
        }
        this.masterSecret = Buffer.from(opts.masterSecret, "utf8");
        this.sessionTtlMs = opts.sessionTtlMs ?? 24 * 60 * 60 * 1000;
        this.network = opts.network ?? "devnet";
    }

    /**
     * login() is idempotent: calling it twice with the same salt returns the
     * same public key but a fresh session token.
     */
    login(clientSalt: string): LoginResponse {
        this.validateSalt(clientSalt);

        // Derive deterministic 32-byte seed via HKDF
        const seed = this.deriveSeed(clientSalt);

        // Derive ed25519 keypair from seed
        const keypair = nacl.sign.keyPair.fromSeed(seed);
        const publicKey = bs58.encode(keypair.publicKey);

        // Generate a new opaque session token
        const sessionToken = crypto.randomBytes(32).toString("hex");
        const now = Date.now();

        const record: WalletRecord = {
            publicKey,
            secretKey: keypair.secretKey,
            clientSalt,
            sessionToken,
            createdAt: now,
            lastSeenAt: now,
        };

        // Evict any previous session for this public key
        const prev = this.byPublicKey.get(publicKey);
        if (prev) {
            this.sessions.delete(prev.sessionToken);
        }

        this.sessions.set(sessionToken, record);
        this.byPublicKey.set(publicKey, record);

        return {
            publicKey,
            sessionToken,
            createdAt: now,
            network: this.network,
        };
    }

    /**
     * resolve() validates a session token and returns the WalletRecord.
     * Returns null if the token is unknown or expired.
     */
    resolve(sessionToken: string): WalletRecord | null {
        const record = this.sessions.get(sessionToken);
        if (!record) return null;

        const age = Date.now() - record.createdAt;
        if (age > this.sessionTtlMs) {
            this.sessions.delete(sessionToken);
            this.byPublicKey.delete(record.publicKey);
            return null;
        }

        record.lastSeenAt = Date.now();
        return record;
    }

    /**
     * logout() invalidates a session token.
     */
    logout(sessionToken: string): boolean {
        const record = this.sessions.get(sessionToken);
        if (!record) return false;
        this.sessions.delete(sessionToken);
        this.byPublicKey.delete(record.publicKey);
        return true;
    }

    /**
     * getByPublicKey() — useful for on-chain verification flows.
     */
    getByPublicKey(publicKey: string): WalletRecord | null {
        return this.byPublicKey.get(publicKey) ?? null;
    }

    /** Active session count — useful for health/metrics endpoints. */
    get sessionCount(): number {
        return this.sessions.size;
    }

    // ── private helpers ──────────────────────────────────────────────────────

    private deriveSeed(clientSalt: string): Uint8Array {
        // HKDF-SHA256: extract + expand
        // Extract: PRK = HMAC-SHA256(salt=clientSalt, ikm=masterSecret)
        const prk = crypto.createHmac("sha256", clientSalt)
            .update(this.masterSecret)
            .digest();

        // Expand: OKM = HMAC-SHA256(PRK, info || 0x01)
        const info = Buffer.from("game-protocol-v1");
        const okm = crypto.createHmac("sha256", prk)
            .update(Buffer.concat([info, Buffer.from([0x01])]))
            .digest();

        // Return first 32 bytes as the ed25519 seed
        return new Uint8Array(okm.subarray(0, 32));
    }

    private validateSalt(salt: string): void {
        if (typeof salt !== "string") throw new Error("salt must be a string");
        if (salt.length < 8) throw new Error("salt must be at least 8 characters");
        if (salt.length > 256) throw new Error("salt must be at most 256 characters");
        // Only allow printable ASCII to prevent injection
        if (!/^[\x20-\x7E]+$/.test(salt)) {
            throw new Error("salt must contain only printable ASCII characters");
        }
    }
}
