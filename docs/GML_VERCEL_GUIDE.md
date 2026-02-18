# GameMaker (GML) & Vercel Integration Guide

This guide explains how to consume the Auth Server from GameMaker and how to deploy it to Vercel.

## 1. Vercel Deployment

The server is ready for Vercel. It uses `server/server.mjs` exposed via `api/index.mjs`.

### Steps
1.  Push this repository to GitHub.
2.  Import project in [Vercel Dashboard](https://vercel.com/new).
3.  **Environment Variables**: Add `MASTER_SECRET` in Vercel Project Settings.
    *   `MASTER_SECRET`: (Generate a long random string)
    *   `SOLANA_NETWORK`: `devnet`
4.  **Deploy**. Vercel automatically detects the API functions.

Your API base URL will be: `https://your-project.vercel.app/api`

---

## 2. GameMaker (GML) Integration

To authenticate and get a player's public key, use `http_request`.

### Login Script (`scr_game_protocol_login`)

```gml
/// @function scr_game_protocol_login(salt, callback_script)
/// @param {string} salt - Unique player identifier (e.g. UUID)
/// @param {script} callback - Script to call with result

var salt = argument0;
var callback = argument1;

var url = "https://your-project.vercel.app/api/login";
var header_map = ds_map_create();
ds_map_add(header_map, "Content-Type", "application/json");

var body_struct = { salt: salt };
var body_json = json_stringify(body_struct);

// Send Request
var request_id = http_request(url, "POST", header_map, body_json);

// Clean up map
ds_map_destroy(header_map);

return request_id;
```

### Handling the Response (HTTP Async Event)

```gml
// HTTP Async Event
var type = ds_map_find_value(async_load, "type");

if (type == "http_request_result") {
    var status = ds_map_find_value(async_load, "http_status");
    var result_str = ds_map_find_value(async_load, "result");
    
    if (status == 200) {
        var response_data = json_parse(result_str);
        
        var public_key = response_data.publicKey;
        var session_token = response_data.sessionToken;
        
        show_debug_message("Login Success!");
        show_debug_message("Public Key: " + public_key);
        
        // Store session_token for future authenticated calls
        global.session_token = session_token;
    } else {
        show_debug_message("Login Failed: " + string(status));
    }
}
```

### Authenticated Request Example (`GET /me`)

```gml
var url = "https://your-project.vercel.app/api/me";
var header_map = ds_map_create();
ds_map_add(header_map, "Authorization", "Bearer " + global.session_token);

http_request(url, "GET", header_map, "");
ds_map_destroy(header_map);
```

## 3. Important Notes

*   **Custody**: The private key is held securely on the server (in memory). It is regenerated deterministically from the `salt` + `MASTER_SECRET`.
*   **Session**: The `sessionToken` grants access to `/me`. On Vercel (serverless), sessions are in-memory and may reset if the function goes cold.
*   **Best Practice**: If a session invalidates (401 error), your game should simply call `/login` again internally to get a fresh token. The `publicKey` will remain the same.
