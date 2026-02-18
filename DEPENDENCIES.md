# Dependencies and Issue Log

## Core Rust Dependencies

| Package | Version | Reason |
|:---|:---|:---|
| **anchor-lang** | `0.30.1` | Required for `ephemeral-rollups-sdk` compatibility. Updated from `0.29.0`. |
| **solana-program** | `1.18.x` | Base Solana program SDK. |
| **ephemeral-rollups-sdk** | `0.2.1` | MagicBlock Ephemeral Rollups integration. Pinned to `0.2.1` as it was the latest compatible version found that works with `anchor-lang 0.30.1` and `rustc 1.75.0`. |
| **borsh** | `1.5.1` | **PINNED**. Pinned to `1.5.1` (downgraded from `1.6.0`) because newer versions require `rustc 1.77+`, but the current environment uses `rustc 1.75.0`. This was critical to resolve build failures. |
| **blake3** | `=1.5.0` | Pinned to avoid dependency conflicts. |
| **constant_time_eq** | `=0.3.0` | Pinned to avoid dependency conflicts. |
| **winnow** | `=0.4.1` | Pinned to avoid dependency conflicts. |
| **proc-macro-crate** | `=3.1.0` | Pinned to avoid dependency conflicts. |
| **indexmap** | `=2.11.0` | Pinned to avoid dependency conflicts. |
| **ahash** | `=0.8.11` | Pinned to avoid dependency conflicts. |

## TypeScript/JavaScript Dependencies

| Package | Version | Reason |
|:---|:---|:---|
| **@coral-xyz/anchor** | `^0.30.1` | Updated to match Rust `anchor-lang` version for IDL compatibility. |
| **@magicblock-labs/ephemeral-rollups-sdk** | `^0.2.1` | Client-side SDK for interacting with MagicBlock ER validators, includes `GetCommitmentSignature` helper. |

## Major Issues Resolved

### 1. Build Environment Compatibility
*   **Issue**: Compilation failure: `package 'pinocchio-system v0.3.0' cannot be built because it requires rustc 1.79 or newer`.
*   **Fix**: Downgraded/Switched `ephemeral-rollups-sdk` to version `0.2.1` which does not depend on the newer `pinocchio` crate.
*   **Issue**: Compilation failure: `package 'borsh v1.6.0' cannot be built because it requires rustc 1.77.0 or newer`.
*   **Fix**: Modified `Cargo.toml` to remove explicit `borsh` dependency or pin it to `1.5.1` via `Cargo.lock` manipulation (using `cargo update -p borsh --precise 1.5.1`).

### 2. Code Compilation
*   **Issue**: `undelegate_player` instruction missing or failing due to lifetime issues (`temporary value dropped while borrowed`).
*   **Fix**: Refactored `undelegate_player` to create explicit variable bindings for `AccountInfo` references before passing them to `commit_and_undelegate_accounts`, ensuring they live long enough.
*   **Issue**: `MagicProgram` re-import error (`the name 'MagicProgram' is defined multiple times`).
*   **Fix**: Cleaned up imports in `lib.rs`, removing redundant imports that conflicted with macro-generated code.
*   **Issue**: `Module` unclosed delimiter.
*   **Fix**: Corrected the nested module structure in `lib.rs` by adding missing braces.

### 3. IDL Generation
*   **Issue**: `Code not parseable: Error("expected =")` during `anchor build`.
*   **Root Cause**: `anchor-cli` version mismatch (0.29.0 installed vs 0.30.1 required by `anchor-lang`). The newer macro syntax from `ephemeral-rollups-sdk` is not parseable by the older CLI.
*   **Status**: **KNOWN LIMITATION**. The program binary (`.so`) builds successfully. IDL generation fails but does not affect runtime.
*   **Workaround Options**:
     1. **Use anchor-cli 0.29.0 with manual IDL**: The program works fine; manually create IDL from Rust structs if needed for TypeScript.
     2. **Upgrade Rust toolchain to 1.80+**: Required to install anchor-cli 0.30.1, but this may break other dependencies in the project.
     3. **Wait for anchor-cli 0.30.2+**: Future versions may fix the `time` crate compilation issue.

### 4. Anchor CLI Installation (0.30.1)
*   **Issue**: `anchor-cli 0.30.1` installation fails with `error[E0282]: type annotations needed for Box<_>` in the `time` crate.
*   **Root Cause**: Rust compiler version incompatibility. The `time` crate version used by anchor-cli 0.30.1 requires Rust 1.80+ due to an API change.
*   **Fix**: Not resolved. Current environment uses `rustc 1.75.0` (Solana toolchain). Upgrading Rust would require updating the entire Solana toolchain.
*   **Impact**: IDL generation fails, but the program binary is valid and deployable.

## Ephemeral Rollups Integration Details

We implemented the delegation pattern using MagicBlock's SDK:
1.  **Context Structs**: Added `DelegateInput` with `#[delegate]` macro and `UndelegateInput` with `#[commit]` macro (since `#[undelegate]` was not available in v0.2.1).
2.  **State Management**: Used `del` attribute on the `player` account to automatically create buffer/metadata PDAs.
3.  **Instruction Logic**:
    *   `delegate_player`: Calls `ctx.accounts.delegate_player(...)` (macro-generated method).
    *   `undelegate_player`: Calls `commit_and_undelegate_accounts(...)` manually.

## Non-JS Client Compatibility

**Key Finding**: MagicBlock's Ephemeral Rollups delegation is **program-level**, not SDK-level. This means:
*   Unity, Unreal, Rust, and other clients interact with the Anchor program via standard Solana JSON-RPC.
*   Clients must manage **dual RPC endpoints**: Solana L1 for delegation/undelegation, MagicBlock L2 for game actions.
*   The Anchor IDL (`target/idl/game_protocol.json`) is the source of truth for all clients.

See `docs/NON_JS_CLIENTS.md` for detailed integration guides.

---

**Status**: The smart contract binary builds successfully! IDL generation is blocked by toolchain constraints but does not affect deployment or runtime functionality.

**Recommendation**: Deploy with anchor-cli 0.29.0 and manually maintain IDL if TypeScript types are needed, or upgrade the entire Rust toolchain to 1.80+ if IDL generation is critical.
