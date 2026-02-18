#!/usr/bin/env node
// Quick smoke test for the login server — pure Node.js, no external deps

const BASE = process.env.BASE_URL || "http://localhost:3333";

async function req(method, path, body, token) {
    const opts = {
        method,
        headers: { "Content-Type": "application/json" },
    };
    if (token) opts.headers["Authorization"] = `Bearer ${token}`;
    if (body) opts.body = JSON.stringify(body);

    const res = await fetch(`${BASE}${path}`, opts);
    const json = await res.json();
    return { status: res.status, json };
}

async function run() {
    console.log(`\n🧪  Testing Game Protocol Auth Server at ${BASE}\n`);

    // 1. Health check
    let r = await req("GET", "/health");
    console.log("1. GET /health →", r.status, JSON.stringify(r.json));

    // 2. Login
    r = await req("POST", "/login", { salt: "gml-player-uuid-abc123" });
    console.log("2. POST /login →", r.status, JSON.stringify(r.json));
    const { sessionToken, publicKey } = r.json;

    // 3. Same salt → same public key
    r = await req("POST", "/login", { salt: "gml-player-uuid-abc123" });
    console.log("3. POST /login (same salt) →", r.status);
    console.log("   Same pubkey?", r.json.publicKey === publicKey ? "✅ YES" : "❌ NO");

    // 4. Different salt → different public key
    r = await req("POST", "/login", { salt: "different-player-xyz789" });
    console.log("4. POST /login (diff salt) →", r.status);
    console.log("   Different pubkey?", r.json.publicKey !== publicKey ? "✅ YES" : "❌ NO");
    console.log("   PubKey:", r.json.publicKey);

    // 5. GET /me
    r = await req("GET", "/me", null, sessionToken);
    console.log("5. GET /me →", r.status, JSON.stringify(r.json));

    // 6. Logout
    r = await req("DELETE", "/logout", null, sessionToken);
    console.log("6. DELETE /logout →", r.status, JSON.stringify(r.json));

    // 7. /me after logout → 401
    r = await req("GET", "/me", null, sessionToken);
    console.log("7. GET /me (after logout) →", r.status, r.json.error);

    // 8. Short salt → 400
    r = await req("POST", "/login", { salt: "short" });
    console.log("8. POST /login (short salt) →", r.status, r.json.message || r.json.error);

    // 9. No token → 401
    r = await req("GET", "/me");
    console.log("9. GET /me (no token) →", r.status, r.json.error);

    console.log("\n✅  All tests done\n");
}

run().catch(e => { console.error("❌ Error:", e.message); process.exit(1); });
