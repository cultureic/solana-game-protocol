# Quick Start Guide

This guide will get you up and running with the Game Protocol SDK in 5 minutes.

## Prerequisites

- Node.js 16+ installed
- Solana CLI installed
- Anchor CLI 0.29.0+ installed

## 1. Installation

```bash
# Clone or navigate to the project
cd game_protocol

# Install dependencies
npm install

# Build the program
anchor build
```

## 2. Local Testing

```bash
# Start local validator (in a separate terminal)
solana-test-validator

# Run tests
anchor test --skip-local-validator

# Or run the full workflow example
npm run workflow
```

## 3. Deploy to Devnet

```bash
# Set cluster to devnet
solana config set --url devnet

# Check your balance
solana balance

# Request airdrop if needed
solana airdrop 2

# Deploy the program
anchor deploy
```

## 4. Initialize Game Config

```typescript
import * as anchor from "@coral-xyz/anchor";

const provider = anchor.AnchorProvider.env();
const program = anchor.workspace.GameProtocol;

const [gameConfigPda] = anchor.web3.PublicKey.findProgramAddressSync(
  [Buffer.from("game_config")],
  program.programId
);

await program.methods
  .initializeGame(new anchor.BN(10)) // 10 XP per action
  .accounts({
    gameConfig: gameConfigPda,
    admin: provider.wallet.publicKey,
    systemProgram: anchor.web3.SystemProgram.programId,
  })
  .rpc();
```

## 5. Use the SDK

### Basic Usage (L1 Only)

```typescript
import { GameProtocolSDK } from "./app/game_protocol_sdk";

const sdk = new GameProtocolSDK(program, provider);

// Register a player
const [playerPda] = anchor.web3.PublicKey.findProgramAddressSync(
  [Buffer.from("player"), user.publicKey.toBuffer()],
  program.programId
);

await program.methods
  .registerPlayer()
  .accounts({
    player: playerPda,
    user: user.publicKey,
    systemProgram: anchor.web3.SystemProgram.programId,
  })
  .signers([user])
  .rpc();

// Reward player
await program.methods
  .rewardPlayer()
  .accounts({
    player: playerPda,
    authority: user.publicKey,
    gameConfig: gameConfigPda,
  })
  .signers([user])
  .rpc();
```

### Advanced Usage (With Ephemeral Rollups)

```typescript
// 1. Delegate to L2
const delegateTx = await sdk.delegateAccount(
  playerPda,
  [Buffer.from("player"), user.publicKey.toBuffer()]
);

// 2. Execute actions on L2 (instant, gasless)
const l2Tx = await sdk.executeActionL2(
  "rewardPlayer",
  [],
  {
    player: playerPda,
    authority: user.publicKey,
    gameConfig: gameConfigPda,
  }
);

// 3. Settle back to L1
const settleTx = await sdk.undelegate(playerPda);
```

## 6. Run the Complete Workflow

We've provided a complete example that demonstrates the full delegation cycle:

```bash
npm run workflow
```

This will:
1. Initialize the game config
2. Register a player
3. Delegate to Ephemeral Rollup
4. Execute game actions on L2
5. Undelegate and settle to L1

## 7. Integration with Other Platforms

### Unity (C#)
See `docs/NON_JS_CLIENTS.md` for Unity integration using `Solana.Unity-SDK`.

### Unreal Engine (C++)
See `docs/NON_JS_CLIENTS.md` for C++ integration patterns.

### Rust
See `docs/NON_JS_CLIENTS.md` for native Rust client examples.

## Common Issues

### Issue: "IDL not found"
**Solution**: The IDL generation may fail with anchor-cli 0.29.0. The program still works. You can:
- Manually create the IDL from the Rust structs
- Use the program without TypeScript types
- Upgrade to anchor-cli 0.30.1+ (requires Rust 1.80+)

### Issue: "Airdrop failed"
**Solution**: Devnet airdrops are rate-limited. Wait a few minutes and try again, or use a faucet website.

### Issue: "Delegation failed"
**Solution**: Delegation requires a MagicBlock validator. In local testing, this is expected to fail. Deploy to devnet and use MagicBlock's devnet validator: `https://devnet.magicblock.app`

## Next Steps

- **Read the Architecture**: See `ARCHITECTURE.md` for system design
- **Check Dependencies**: See `DEPENDENCIES.md` for version compatibility
- **Deploy Guide**: See `docs/DEPLOYMENT.md` for production deployment
- **Multi-Platform**: See `docs/NON_JS_CLIENTS.md` for Unity/Unreal integration

## Support

- MagicBlock Docs: https://docs.magicblock.gg
- Solana Docs: https://docs.solana.com
- Anchor Docs: https://www.anchor-lang.com

---

**Happy Building! 🚀**
