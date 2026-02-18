import Fastify, { FastifyInstance, FastifyRequest, FastifyReply } from "fastify";
import cors from "@fastify/cors";
import rateLimit from "@fastify/rate-limit";
import { WalletStore } from "./wallet_store.js";
import * as dotenv from "dotenv";

dotenv.config();

// ── Config ────────────────────────────────────────────────────────────────────

const PORT = Number(process.env.PORT ?? 3000);
const HOST = process.env.HOST ?? "0.0.0.0";
const MASTER_SECRET = process.env.MASTER_SECRET ?? "";
const NETWORK = process.env.SOLANA_NETWORK ?? "devnet";
const SESSION_TTL_HOURS = Number(process.env.SESSION_TTL_HOURS ?? 24);

if (!MASTER_SECRET) {
    console.error("❌  MASTER_SECRET env var is required. Set it in .env");
    process.exit(1);
}

// ── Wallet store (singleton) ──────────────────────────────────────────────────

const store = new WalletStore({
    masterSecret: MASTER_SECRET,
    sessionTtlMs: SESSION_TTL_HOURS * 60 * 60 * 1000,
    network: NETWORK,
});

// ── Fastify instance ──────────────────────────────────────────────────────────

const app: FastifyInstance = Fastify({
    logger: {
        level: process.env.LOG_LEVEL ?? "info",
        transport: {
            target: "pino-pretty",
            options: { colorize: true },
        },
    },
});

// ── Plugins ───────────────────────────────────────────────────────────────────

await app.register(cors, {
    origin: process.env.CORS_ORIGIN ?? "*",
    methods: ["GET", "POST", "DELETE"],
});

await app.register(rateLimit, {
    max: 30,
    timeWindow: "1 minute",
    errorResponseBuilder: () => ({
        error: "Too many requests",
        message: "Rate limit exceeded. Please wait before retrying.",
    }),
});

// ── Middleware: session auth ───────────────────────────────────────────────────

/**
 * Extracts and validates the Bearer token from the Authorization header.
 * Attaches the WalletRecord to request for downstream handlers.
 */
async function requireSession(
    request: FastifyRequest,
    reply: FastifyReply
): Promise<void> {
    const auth = request.headers.authorization ?? "";
    const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";

    if (!token) {
        reply.code(401).send({ error: "Unauthorized", message: "Missing Bearer token" });
        return;
    }

    const record = store.resolve(token);
    if (!record) {
        reply.code(401).send({ error: "Unauthorized", message: "Invalid or expired session" });
        return;
    }

    // Attach to request for downstream use
    (request as any).walletRecord = record;
}

// ── Routes ────────────────────────────────────────────────────────────────────

/**
 * POST /login
 *
 * The GML client sends a salt it controls (e.g. a hashed player ID or UUID).
 * The server derives a deterministic Solana keypair from (masterSecret, salt),
 * stores it in memory, and returns the public key + a session token.
 *
 * The private key NEVER leaves the server.
 *
 * Body:
 *   { "salt": "any-string-8-to-256-chars" }
 *
 * Response:
 *   {
 *     "publicKey":    "base58 Solana address",
 *     "sessionToken": "hex bearer token",
 *     "createdAt":    1234567890000,
 *     "network":      "devnet"
 *   }
 */
app.post<{
    Body: { salt: string };
}>(
    "/login",
    {
        schema: {
            body: {
                type: "object",
                required: ["salt"],
                properties: {
                    salt: { type: "string", minLength: 8, maxLength: 256 },
                },
                additionalProperties: false,
            },
            response: {
                200: {
                    type: "object",
                    properties: {
                        publicKey: { type: "string" },
                        sessionToken: { type: "string" },
                        createdAt: { type: "number" },
                        network: { type: "string" },
                    },
                },
            },
        },
    },
    async (request, reply) => {
        const { salt } = request.body;

        try {
            const result = store.login(salt);
            request.log.info({ publicKey: result.publicKey }, "Player logged in");
            return reply.code(200).send(result);
        } catch (err: any) {
            request.log.warn({ err: err.message }, "Login failed");
            return reply.code(400).send({ error: "Bad Request", message: err.message });
        }
    }
);

/**
 * GET /me
 *
 * Returns the wallet info for the currently authenticated session.
 * Requires: Authorization: Bearer <sessionToken>
 *
 * Response:
 *   {
 *     "publicKey":   "base58 Solana address",
 *     "network":     "devnet",
 *     "createdAt":   1234567890000,
 *     "lastSeenAt":  1234567890000
 *   }
 */
app.get(
    "/me",
    { preHandler: requireSession },
    async (request, reply) => {
        const record = (request as any).walletRecord;
        return reply.send({
            publicKey: record.publicKey,
            network: NETWORK,
            createdAt: record.createdAt,
            lastSeenAt: record.lastSeenAt,
        });
    }
);

/**
 * DELETE /logout
 *
 * Invalidates the current session token.
 * Requires: Authorization: Bearer <sessionToken>
 *
 * Response:
 *   { "ok": true }
 */
app.delete(
    "/logout",
    { preHandler: requireSession },
    async (request, reply) => {
        const record = (request as any).walletRecord;
        store.logout(record.sessionToken);
        request.log.info({ publicKey: record.publicKey }, "Player logged out");
        return reply.send({ ok: true });
    }
);

/**
 * GET /health
 *
 * Liveness probe — no auth required.
 */
app.get("/health", async (_request, reply) => {
    return reply.send({
        status: "ok",
        network: NETWORK,
        activeSessions: store.sessionCount,
        uptime: process.uptime(),
    });
});

// ── Start ─────────────────────────────────────────────────────────────────────

try {
    await app.listen({ port: PORT, host: HOST });
    console.log(`\n🚀  Game Protocol Auth Server`);
    console.log(`   Listening on  http://${HOST}:${PORT}`);
    console.log(`   Network:      ${NETWORK}`);
    console.log(`   Session TTL:  ${SESSION_TTL_HOURS}h`);
    console.log(`\n   Endpoints:`);
    console.log(`   POST   /login   — derive wallet from client salt`);
    console.log(`   GET    /me      — get current session info`);
    console.log(`   DELETE /logout  — invalidate session`);
    console.log(`   GET    /health  — liveness probe\n`);
} catch (err) {
    app.log.error(err);
    process.exit(1);
}
