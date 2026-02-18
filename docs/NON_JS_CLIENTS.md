# Non-JavaScript Client Integration Guide

This guide explains how to integrate the Game Protocol SDK with non-JavaScript clients (Unity, Unreal Engine, Rust, GameMaker, etc.).

## Core Principle: Program-Level Delegation

**Important**: MagicBlock's Ephemeral Rollups delegation is handled at the **Solana program level** (Rust/Anchor), not by client SDKs. Game clients interact with the system by:

1. **Sending delegation transactions** to the Solana program
2. **Switching RPC endpoints** to the MagicBlock validator
3. **Executing game actions** on the Ephemeral Rollup (L2)
4. **Triggering settlement** back to Solana (L1)

---

## Architecture Overview

```
┌─────────────────────────────────────────────────────────────┐
│  Game Client (Unity/Unreal/Rust/GameMaker/etc.)             │
│  - Wallet Management (Keypair)                              │
│  - Transaction Signing                                      │
│  - RPC Endpoint Switching                                   │
└─────────────────────────────────────────────────────────────┘
                          │
                          ▼
┌─────────────────────────────────────────────────────────────┐
│  Solana RPC (L1) - https://api.devnet.solana.com            │
│  - Used for: Delegation, Undelegation, Settlement           │
└─────────────────────────────────────────────────────────────┘
                          │
                          ▼
┌─────────────────────────────────────────────────────────────┐
│  MagicBlock ER Validator (L2) - https://devnet.magicblock.app│
│  - Used for: Game Actions (Instant, Gasless)                │
└─────────────────────────────────────────────────────────────┘
                          │
                          ▼
┌─────────────────────────────────────────────────────────────┐
│  Game Protocol (Anchor Program)                             │
│  - delegate_player()                                        │
│  - reward_player()                                          │
│  - undelegate_player()                                      │
└─────────────────────────────────────────────────────────────┘
```

---

## Language-Specific Integration

### 1. Unity (C#)

**SDK**: [Solana.Unity-SDK](https://github.com/magicblock-labs/Solana.Unity-SDK)

#### Installation
```bash
# Add via Unity Package Manager
https://github.com/magicblock-labs/Solana.Unity-SDK.git
```

#### Basic Flow
```csharp
using Solana.Unity.SDK;
using Solana.Unity.Rpc;

public class GameProtocolClient : MonoBehaviour
{
    private IRpcClient solanaRpc;
    private IRpcClient magicBlockRpc;
    private Account playerWallet;
    
    void Start()
    {
        // Initialize dual RPC clients
        solanaRpc = ClientFactory.GetClient(Cluster.DevNet);
        magicBlockRpc = ClientFactory.GetClient("https://devnet.magicblock.app");
        
        // Load or generate wallet
        playerWallet = new Account();
    }
    
    // Step 1: Delegate to Ephemeral Rollup (L1 Transaction)
    public async Task DelegatePlayer()
    {
        var tx = new Transaction();
        tx.Add(GameProtocolProgram.DelegatePlayer(
            playerPda: playerPDA,
            payer: playerWallet.PublicKey
        ));
        
        // Send to L1
        await solanaRpc.SendTransactionAsync(tx, playerWallet);
    }
    
    // Step 2: Execute Game Action (L2 Transaction - Instant!)
    public async Task RewardPlayer()
    {
        var tx = new Transaction();
        tx.Add(GameProtocolProgram.RewardPlayer(
            player: playerPDA,
            authority: playerWallet.PublicKey
        ));
        
        // Send to L2 (MagicBlock)
        await magicBlockRpc.SendTransactionAsync(tx, playerWallet);
    }
    
    // Step 3: Undelegate (Settlement to L1)
    public async Task UndelegatePlayer()
    {
        var tx = new Transaction();
        tx.Add(GameProtocolProgram.UndelegatePlayer(
            player: playerPDA,
            payer: playerWallet.PublicKey
        ));
        
        // Send to L1
        await solanaRpc.SendTransactionAsync(tx, playerWallet);
    }
}
```

#### Generating C# Bindings from IDL
```bash
# Use Solana.Unity.Anchor to generate C# classes from your IDL
anchor idl parse -f target/idl/game_protocol.json > game_protocol.idl
# Then use the Unity SDK's code generator
```

---

### 2. Unreal Engine (C++)

**SDK**: Use [Solana C++ SDK](https://github.com/many-exchange/solana-cpp) or custom HTTP client

#### Basic Flow (Pseudo-code)
```cpp
#include "SolanaRpcClient.h"

class AGameProtocolClient : public AActor
{
private:
    FSolanaRpcClient* SolanaRpc;
    FSolanaRpcClient* MagicBlockRpc;
    FKeypair PlayerWallet;
    
public:
    void BeginPlay() override
    {
        SolanaRpc = new FSolanaRpcClient("https://api.devnet.solana.com");
        MagicBlockRpc = new FSolanaRpcClient("https://devnet.magicblock.app");
        PlayerWallet = FKeypair::Generate();
    }
    
    void DelegatePlayer()
    {
        // Build transaction using Anchor IDL
        FTransaction Tx;
        Tx.AddInstruction(BuildDelegateInstruction(PlayerPDA, PlayerWallet.PublicKey));
        
        // Send to L1
        SolanaRpc->SendTransaction(Tx, PlayerWallet);
    }
    
    void RewardPlayer()
    {
        FTransaction Tx;
        Tx.AddInstruction(BuildRewardInstruction(PlayerPDA));
        
        // Send to L2
        MagicBlockRpc->SendTransaction(Tx, PlayerWallet);
    }
};
```

**Note**: Unreal integration requires manual IDL parsing or using a JSON-RPC library to call the program instructions.

---

### 3. Rust (Native Client)

**SDK**: Use `anchor-client` or `solana-client`

#### Installation
```toml
[dependencies]
anchor-client = "0.30.1"
solana-client = "1.18"
solana-sdk = "1.18"
```

#### Basic Flow
```rust
use anchor_client::{Client, Cluster};
use solana_sdk::signature::{Keypair, Signer};

fn main() {
    // Initialize dual clients
    let payer = Keypair::new();
    let l1_client = Client::new(Cluster::Devnet, payer.clone());
    let l2_client = Client::new_with_options(
        Cluster::Custom("https://devnet.magicblock.app".to_string(), "wss://devnet.magicblock.app".to_string()),
        payer.clone(),
        CommitmentConfig::confirmed(),
    );
    
    let program = l1_client.program(GAME_PROTOCOL_ID);
    
    // Step 1: Delegate (L1)
    let tx = program
        .request()
        .accounts(game_protocol::accounts::DelegateInput {
            player: player_pda,
            payer: payer.pubkey(),
            system_program: system_program::ID,
        })
        .args(game_protocol::instruction::DelegatePlayer {})
        .send()?;
    
    // Step 2: Reward (L2)
    let l2_program = l2_client.program(GAME_PROTOCOL_ID);
    let tx = l2_program
        .request()
        .accounts(game_protocol::accounts::RewardPlayer {
            player: player_pda,
            authority: payer.pubkey(),
            game_config: game_config_pda,
        })
        .args(game_protocol::instruction::RewardPlayer {})
        .send()?;
    
    // Step 3: Undelegate (L1)
    let tx = program
        .request()
        .accounts(game_protocol::accounts::UndelegateInput {
            player: player_pda,
            payer: payer.pubkey(),
        })
        .args(game_protocol::instruction::UndelegatePlayer {})
        .send()?;
}
```

---

### 4. GameMaker (GML + Extension)

**Approach**: Use HTTP requests to interact with Solana RPC

#### Basic Flow (GML)
```gml
// Initialize endpoints
global.solana_rpc = "https://api.devnet.solana.com";
global.magicblock_rpc = "https://devnet.magicblock.app";
global.player_wallet = keypair_generate();

// Step 1: Delegate Player (L1)
function delegate_player() {
    var tx = transaction_create();
    transaction_add_instruction(tx, "delegatePlayer", {
        player: global.player_pda,
        payer: global.player_wallet.pubkey
    });
    
    var signed_tx = transaction_sign(tx, global.player_wallet);
    http_post_json(global.solana_rpc, signed_tx);
}

// Step 2: Reward Player (L2 - Instant!)
function reward_player() {
    var tx = transaction_create();
    transaction_add_instruction(tx, "rewardPlayer", {
        player: global.player_pda,
        authority: global.player_wallet.pubkey
    });
    
    var signed_tx = transaction_sign(tx, global.player_wallet);
    http_post_json(global.magicblock_rpc, signed_tx); // L2!
}
```

**Implementation**: You'll need to create a native extension (C/C++) or use an existing Solana library wrapper for transaction signing.

---

## Key Integration Points

### 1. IDL (Interface Definition Language)
All clients need the Anchor IDL to construct transactions:

```bash
# Generate IDL
anchor build
# IDL is at: target/idl/game_protocol.json
```

Distribute this JSON file to your client developers. They can use it to:
- Generate language-specific bindings (Unity, Rust)
- Manually construct instructions (Unreal, GameMaker)

### 2. RPC Endpoint Management

**Critical**: Clients must switch between two RPC endpoints:

| Operation | Endpoint | Purpose |
|-----------|----------|---------|
| `delegate_player` | Solana L1 | Move account to ER |
| `reward_player` | MagicBlock L2 | Instant game action |
| `undelegate_player` | Solana L1 | Settle back to L1 |

### 3. Account State Synchronization

After delegation, clients should:
1. **Poll the L2 endpoint** for account state during gameplay
2. **Cache state locally** to avoid RPC calls every frame
3. **Verify settlement** on L1 after undelegation

---

## Testing Non-JS Clients

### Local Development
```bash
# Start local validator with ER support
magicblock-validator --enable-ephemeral-rollups

# Deploy your program
anchor deploy --provider.cluster localnet

# Point your client to:
# L1: http://localhost:8899
# L2: http://localhost:8900 (ER validator)
```

### Devnet Testing
```bash
# Deploy to devnet
anchor deploy --provider.cluster devnet

# Configure client:
# L1: https://api.devnet.solana.com
# L2: https://devnet.magicblock.app
```

---

## Common Patterns

### Pattern 1: Session-Based Gameplay
```
1. Player logs in → delegate_player() [L1]
2. Player plays for 30 minutes → All actions on L2 (instant, free)
3. Player logs out → undelegate_player() [L1, settles final state]
```

### Pattern 2: Periodic Settlement
```
1. delegate_player() [L1]
2. Play for 5 minutes → L2 actions
3. Auto-commit every 5 minutes → Partial settlement to L1
4. Continue playing → L2 actions
5. undelegate_player() [L1, final settlement]
```

---

## FAQ

**Q: Do I need a separate SDK for each language?**
A: No. The core logic is in the Anchor program. Clients just need to send JSON-RPC transactions. Use existing Solana SDKs for your language.

**Q: How do I handle wallet management in Unity/Unreal?**
A: Use the Solana.Unity-SDK (Unity) or implement keypair generation using libsodium (Unreal/C++).

**Q: Can I use the same wallet on L1 and L2?**
A: Yes! The same keypair signs transactions for both endpoints.

**Q: What if the L2 validator goes offline?**
A: Accounts have a timeout mechanism. After the timeout, users can force-undelegate from L1 to recover their accounts.

---

## Resources

- [MagicBlock Docs](https://docs.magicblock.gg)
- [Solana.Unity-SDK](https://github.com/magicblock-labs/Solana.Unity-SDK)
- [Anchor Client (Rust)](https://docs.rs/anchor-client)
- [Solana JSON-RPC API](https://docs.solana.com/api/http)
