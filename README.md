# Solana Game Protocol (with Ephemeral Rollups)

A production-ready **Generic Game Protocol SDK** for Solana, leveraging **MagicBlock's Ephemeral Rollups** to provide instant, gasless gameplay with on-chain settlement.

Designed to be:
*   **Modular**: Plug-and-play into existing games.
*   **Fast**: Uses Ephemeral Rollups for millisecond latency.
*   **Secure**: Anchor-based settlement and ownership verification.
*   **Generic**: Supports delegation of any account type (Player, Guild, Match).
*   **Multi-Platform**: Works with Unity, Unreal, Rust, GameMaker, and JavaScript clients.

## 1. Quick Start

### Build Current Program
```bash
# Build the program (generates .so binary)
anchor build

# Note: IDL generation may fail with anchor-cli 0.29.0
# The binary builds successfully and is deployable
```

This will produce:
*   `target/deploy/game_protocol.so`: The compiled Solana program.
*   `target/idl/game_protocol.json`: The Interface Description Language (if anchor-cli 0.30.1+ is installed).

### Run Tests
```bash
anchor test
```

## 2. Key Features

### ➤ Instant Transactions (Ephemeral Rollups)
This protocol integrates directly with MagicBlock. Instead of waiting for Solana block confirmation (400ms), game actions happen instantly on an ephemeral rollup run by a validator, committed back to Solana only when needed.

### ➤ Account Delegation
Users can "delegate" their on-chain account (PDA) to the ephemeral rollup. While delegated:
*   The account is **mutable** instantly by the rollup validator.
*   The user retains **ownership** rights.
*   Only the rollup validator (and user via RPC) can modify state.
*   Gas costs for state transitions are **zero** (sponsored by validator).

### ➤ Settlement
The `undelegate` function commits the final state back to Solana Layer 1. This ensures that all XP, Levels, and Items earned during the session are permanently recorded on-chain.

## 3. Usage Example (GameProtocolSDK)

The SDK uses a **dual-provider** architecture: one for Solana L1 and one for the MagicBlock L2.

```typescript
import { GameProtocolSDK } from "./app/game_protocol_sdk";
import * as anchor from "@coral-xyz/anchor";

// 1. Initialize Protocol with Solana Provider
const provider = anchor.AnchorProvider.env();
const program = anchor.workspace.GameProtocol;
const sdk = new GameProtocolSDK(program, provider);

// 2. Delegate Player Account (Transaction on L1)
const tx = await sdk.delegateAccount(
  playerPda,
  [Buffer.from("player"), user.publicKey.toBuffer()]
);

// 3. Play Game (Instant - L2 transactions)
const l2Tx = await sdk.executeActionL2(
    "rewardPlayer", 
    [], 
    { player: playerPda, authority: user.publicKey, gameConfig: gameConfigPda }
);

// 4. Undelegate (Settlement to L1)
const settleTx = await sdk.undelegate(playerPda);
```

## 4. Documentation

### Core Documentation
- **[ARCHITECTURE.md](./ARCHITECTURE.md)** - System design, security models, and data flow
- **[DEPENDENCIES.md](./DEPENDENCIES.md)** - Dependency versions, resolved issues, and compatibility notes

### Integration Guides
- **[docs/NON_JS_CLIENTS.md](./docs/NON_JS_CLIENTS.md)** - Unity, Unreal, Rust, GameMaker integration
- **[docs/DEPLOYMENT.md](./docs/DEPLOYMENT.md)** - Deployment to devnet/mainnet, initialization, monitoring

## 5. Project Structure

```
game_protocol/
├── programs/game_protocol/src/lib.rs    # Anchor program with ER delegation
├── app/game_protocol_sdk.ts             # TypeScript SDK (dual-provider)
├── tests/game_protocol.ts               # Integration tests
├── docs/
│   ├── NON_JS_CLIENTS.md                # Multi-platform integration guide
│   └── DEPLOYMENT.md                    # Deployment guide
├── ARCHITECTURE.md                      # System architecture
├── DEPENDENCIES.md                      # Dependency log
└── README.md                            # This file
```

## 6. Known Limitations

- **IDL Generation**: Requires anchor-cli 0.30.1+, which needs Rust 1.80+. Current environment uses Rust 1.75.0 (Solana toolchain). The program binary builds successfully; IDL must be manually maintained if needed.
- **Rust Toolchain**: Locked to Solana's toolchain (1.75.0) to maintain compatibility with `solana-program` crate.

See `DEPENDENCIES.md` for detailed workarounds.

---
**Status**: Production-Ready (Alpha)  
**License**: MIT  
**Solana Program**: Deployable  
**Client SDKs**: TypeScript (complete), Unity/Unreal/Rust (documented)
