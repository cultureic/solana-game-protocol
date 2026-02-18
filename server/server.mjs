// Game Protocol Auth Server — plain ESM, no build step needed
// Run with: node server/server.mjs

import { createServer } from "http";
import { createHmac, randomBytes } from "crypto";
import { readFileSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, join } from "path";

// ── Load .env manually (no external deps) ────────────────────────────────────
const __dir = dirname(fileURLToPath(import.meta.url));
try {
    const env = readFileSync(join(__dir, "../.env"), "utf8");
    for (const line of env.split("\n")) {
        const [k, ...v] = line.split("=");
        if (k && !k.startsWith("#") && v.length) process.env[k.trim()] = v.join("=").trim();
    }
} catch { }

const PORT = Number(process.env.PORT ?? 3333);
const MASTER_SECRET = process.env.MASTER_SECRET ?? "";
const NETWORK = process.env.SOLANA_NETWORK ?? "devnet";
const TTL_MS = Number(process.env.SESSION_TTL_HOURS ?? 24) * 3600_000;

// On Vercel, MASTER_SECRET comes from project settings, so we don't exit if missing locally unless running directly
if (!MASTER_SECRET && process.env.NODE_ENV !== 'production') {
    console.warn("⚠️  MASTER_SECRET not set. Authentication will fail.");
}

// ── Wallet derivation (HKDF-SHA256 → ed25519 via nacl) ───────────────────────
import nacl_ from "tweetnacl";
const nacl = nacl_.default || nacl_;

import bs58_ from "bs58";
const bs58 = bs58_.default || bs58_;

function deriveSeed(salt) {
    if (!MASTER_SECRET) throw new Error("Server misconfigured: missing MASTER_SECRET");
    const prk = createHmac("sha256", salt).update(MASTER_SECRET).digest();
    const okm = createHmac("sha256", prk)
        .update(Buffer.concat([Buffer.from("game-protocol-v1"), Buffer.from([0x01])]))
        .digest();
    return new Uint8Array(okm.subarray(0, 32));
}

// ── In-memory session store ───────────────────────────────────────────────────
// Note: In a serverless environment (Vercel), this map is reset on every cold start.
// For production, this should use Redis/KV. For low-volume GML testing, it works fine
// as long as the lambda stays warm, but "login" -> "immediate action" flow works best if
// the client just re-logs in often, or we switch to a stateless JWT approach.
// For this MVP, we'll keep in-memory but warn about it.
const sessions = new Map();
const byPubkey = new Map();

function login(salt) {
    if (!salt || salt.length < 8 || salt.length > 256)
        throw Object.assign(new Error("salt must be 8–256 characters"), { status: 400 });

    const seed = deriveSeed(salt);
    const kp = nacl.sign.keyPair.fromSeed(seed);
    const pubkey = bs58.encode(kp.publicKey);
    const token = randomBytes(32).toString("hex");
    const now = Date.now();

    const prev = byPubkey.get(pubkey);
    if (prev) sessions.delete(prev.token);

    const rec = { publicKey: pubkey, secretKey: kp.secretKey, salt, token, createdAt: now, lastSeenAt: now };
    sessions.set(token, rec);
    byPubkey.set(pubkey, rec);

    return { publicKey: pubkey, sessionToken: token, createdAt: now, network: NETWORK };
}

function resolve(token) {
    const rec = sessions.get(token);
    if (!rec) return null;
    if (Date.now() - rec.createdAt > TTL_MS) {
        sessions.delete(token);
        byPubkey.delete(rec.publicKey);
        return null;
    }
    rec.lastSeenAt = Date.now();
    return rec;
}

function logout(token) {
    const rec = sessions.get(token);
    if (!rec) return false;
    sessions.delete(token);
    byPubkey.delete(rec.publicKey);
    return true;
}

// ── HTTP logic ────────────────────────────────────────────────────────────────
function send(res, status, body) {
    const payload = JSON.stringify(body);
    res.writeHead(status, {
        "Content-Type": "application/json",
        "Content-Length": Buffer.byteLength(payload),
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET,POST,DELETE,OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type,Authorization",
    });
    res.end(payload);
}

function bearerToken(req) {
    const h = req.headers.authorization ?? "";
    return h.startsWith("Bearer ") ? h.slice(7).trim() : null;
}

async function readBody(req) {
    return new Promise((resolve, reject) => {
        let data = "";
        req.on("data", c => { data += c; if (data.length > 4096) reject(new Error("Body too large")); });
        req.on("end", () => { try { resolve(JSON.parse(data || "{}")); } catch { reject(new Error("Invalid JSON")); } });
        req.on("error", reject);
    });
}

// Export the handler for Vercel / serverless use
export const handler = async (req, res) => {
    const { method, url } = req;

    // Vercel sometimes strips /api prefix. We just look at the last part or query parameters if needed.
    // But for simple single-file deployment, we need to handle paths correctly.
    // In `server/server.mjs` running locally, url is `/login`.
    // In Vercel `api/index.mjs`, url might be `/api/login` or just `/`.
    // We'll normalize by checking strict suffix.

    const path = url.split('?')[0];

    if (method === "OPTIONS") return send(res, 204, {});

    try {
        // ── POST /login ──────────────────────────────────────────────────────────
        if (method === "POST" && (path === "/login" || path.endsWith("/login"))) {
            const body = await readBody(req);
            const result = login(body.salt);
            console.log(`[login] pubkey=${result.publicKey}`);
            return send(res, 200, result);
        }

        // ── GET /me ──────────────────────────────────────────────────────────────
        if (method === "GET" && (path === "/me" || path.endsWith("/me"))) {
            const token = bearerToken(req);
            if (!token) return send(res, 401, { error: "Missing Bearer token" });
            const rec = resolve(token);
            if (!rec) return send(res, 401, { error: "Invalid or expired session" });
            return send(res, 200, { publicKey: rec.publicKey, network: NETWORK, createdAt: rec.createdAt, lastSeenAt: rec.lastSeenAt });
        }

        // ── DELETE /logout ────────────────────────────────────────────────────────
        if (method === "DELETE" && (path === "/logout" || path.endsWith("/logout"))) {
            const token = bearerToken(req);
            if (!token) return send(res, 401, { error: "Missing Bearer token" });
            const ok = logout(token);
            if (!ok) return send(res, 401, { error: "Invalid session" });
            return send(res, 200, { ok: true });
        }

        // ── GET /health ───────────────────────────────────────────────────────────
        if (method === "GET" && (path === "/health" || path.endsWith("/health"))) {
            return send(res, 200, { status: "ok", network: NETWORK, activeSessions: sessions.size, uptime: process.uptime() });
        }

        send(res, 404, { error: "Not found", path });

    } catch (err) {
        const status = err.status ?? 500;
        console.error(`[error] ${err.message}`);
        send(res, status, { error: err.message });
    }
};

// Start server if run directly
if (process.argv[1] === fileURLToPath(import.meta.url)) {
    const server = createServer(handler);
    server.listen(PORT, "0.0.0.0", () => {
        console.log(`\n🚀  Game Protocol Auth Server`);
        console.log(`   http://0.0.0.0:${PORT}`);
        console.log(`   Network: ${NETWORK}`);
    });
}
