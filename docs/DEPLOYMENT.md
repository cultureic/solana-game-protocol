# Deployment Guide

This guide covers deploying the Game Protocol to Solana Devnet and configuring it for MagicBlock Ephemeral Rollups.

## Prerequisites

- Anchor CLI 0.29.0+ installed (`avm list`)
- Solana CLI installed (`solana --version`)
- A funded Solana wallet (devnet SOL)

## Step 1: Build the Program

```bash
# Build the program (generates .so binary)
anchor build

# Note: IDL generation may fail with anchor-cli 0.29.0 due to macro syntax
# The binary will still build successfully
```

**Expected Output:**
```
Compiling game_protocol v0.1.0
Finished release [optimized] target(s)
```

The compiled program will be at: `target/deploy/game_protocol.so`

## Step 2: Configure Deployment

### Update Anchor.toml

```toml
[programs.devnet]
game_protocol = "YOUR_PROGRAM_ID_HERE"

[provider]
cluster = "devnet"
wallet = "~/.config/solana/id.json"

[scripts]
test = "yarn run ts-mocha -p ./tsconfig.json -t 1000000 tests/**/*.ts"
```

### Get Program ID

```bash
# If first deployment, generate a new program keypair
solana-keygen new -o target/deploy/game_protocol-keypair.json

# Get the program ID
solana address -k target/deploy/game_protocol-keypair.json
```

Update `declare_id!()` in `programs/game_protocol/src/lib.rs` with this address.

## Step 3: Fund Your Wallet

```bash
# Check current balance
solana balance

# Request airdrop (devnet only)
solana airdrop 2

# Verify balance
solana balance
```

## Step 4: Deploy to Devnet

```bash
# Deploy the program
anchor deploy --provider.cluster devnet

# Verify deployment
solana program show YOUR_PROGRAM_ID
```

**Expected Output:**
```
Program Id: YOUR_PROGRAM_ID
Owner: BPFLoaderUpgradeab1e11111111111111111111111
ProgramData Address: ...
Authority: YOUR_WALLET_ADDRESS
Last Deployed In Slot: ...
Data Length: ... bytes
```

## Step 5: Initialize Game Config

```bash
# Run initialization script
anchor run initialize --provider.cluster devnet
```

Or manually via TypeScript:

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

console.log("Game initialized!");
```

## Step 6: Configure for MagicBlock

### Register with MagicBlock (Optional for Devnet)

For production/mainnet, you may need to register your program with MagicBlock:

```bash
# Contact MagicBlock team or use their CLI (if available)
# This step is typically not required for devnet testing
```

### Test Delegation

```typescript
import { GameProtocolSDK } from "./app/game_protocol_sdk";

const sdk = new GameProtocolSDK(program, provider);

// Register a player
const user = anchor.web3.Keypair.generate();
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

// Delegate to Ephemeral Rollup
const delegateTx = await sdk.delegateAccount(
  playerPda,
  [Buffer.from("player"), user.publicKey.toBuffer()]
);

console.log("Delegated:", delegateTx);

// Execute action on L2
const l2Tx = await sdk.executeActionL2(
  "rewardPlayer",
  [],
  {
    player: playerPda,
    authority: user.publicKey,
    gameConfig: gameConfigPda,
  }
);

console.log("L2 Action:", l2Tx);
```

## Step 7: Verify Deployment

### Check Program Accounts

```bash
# List all program accounts
solana program dump YOUR_PROGRAM_ID program_dump.so

# Verify game config exists
solana account GAME_CONFIG_PDA
```

### Test via CLI

```bash
# Test player registration
anchor run test-register --provider.cluster devnet
```

## Troubleshooting

### Issue: "Insufficient funds"
```bash
# Request more SOL
solana airdrop 2
```

### Issue: "Program deployment failed"
```bash
# Increase compute budget
solana program deploy target/deploy/game_protocol.so \
  --program-id target/deploy/game_protocol-keypair.json \
  --upgrade-authority ~/.config/solana/id.json \
  --max-len 200000
```

### Issue: "IDL not generated"
This is expected with anchor-cli 0.29.0 and the ER SDK macros. The program binary is still valid. You can:
1. Manually create the IDL from the Rust code
2. Upgrade to anchor-cli 0.30.1+ (requires Rust 1.80+)
3. Use the program without TypeScript type safety

## Production Deployment (Mainnet)

### Additional Steps for Mainnet:

1. **Audit the program** - Get a security audit before mainnet deployment
2. **Set upgrade authority** - Consider using a multisig
3. **Test extensively on devnet** - Run full integration tests
4. **Monitor costs** - Deployment and rent costs are real SOL
5. **Coordinate with MagicBlock** - Ensure your program is whitelisted for ER

```bash
# Deploy to mainnet
anchor deploy --provider.cluster mainnet-beta

# Set upgrade authority to multisig (recommended)
solana program set-upgrade-authority YOUR_PROGRAM_ID \
  --new-upgrade-authority MULTISIG_ADDRESS
```

## Monitoring

### Track Program Usage

```bash
# Monitor program logs
solana logs YOUR_PROGRAM_ID

# Check transaction history
solana transaction-history YOUR_WALLET_ADDRESS
```

### MagicBlock Dashboard

Visit [MagicBlock Dashboard](https://dashboard.magicblock.gg) to monitor:
- Delegated accounts
- L2 transaction volume
- Settlement frequency

---

## Next Steps

- Read `docs/NON_JS_CLIENTS.md` for client integration
- Review `ARCHITECTURE.md` for system design
- Check `DEPENDENCIES.md` for version compatibility
