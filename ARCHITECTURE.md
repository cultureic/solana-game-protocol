# Architecture: Solana Game Protocol SDK

This document outlines the architectural plan for integrating the **Game Protocol** into a generic, scalable game framework. The goal is to separate concerns between identity, game logic, and blockchain settlement.

## 1. Core Principles

**Separation of Concerns:**
1.  **Identity Layer**: Manages cryptographic keypairs (user ownership).
2.  **Game Simulation Layer**: Handles the authoritative game logic (server-side).
3.  **Settlement Layer**: The blockchain (Anchor) acts as the final ledger for economic value (XP, tokens, items).

**Custody Model**:
*   *Non-Custodial*: Users own their keys.
*   *Delegated*: Users delegate their account control to a session key (ephemeral rollup) for fast, gasless transactions during gameplay.

## 2. Generic Architecture Overview

```mermaid
graph TD
    Client[Game Client (GameMaker/Unity)] -->|Input + Signatures| Server[Authoritative Game Server]
    Client -->|View State| Server
    Server -->|Validate Logic| Server
    Server -->|Commit State (Batch)| Ephemeral[Ephemeral Rollup (MagicBlock)]
    Ephemeral -->|Settlement| Anchor[Solana Anchor Program]
```

### Components

#### A. Client SDK (Layer 1)
*   **Responsibility**:
    1.  **Identity**: Generate/Load Keypair.
    2.  **Delegation**: Coordinate `delegate_player` transaction to move account to Ephemeral Rollup.
    3.  **Session Management**: Sign game actions with session key.
    4.  **State Sync**: Read state from Ephemeral Rollup (RPC) or Game Server.

#### B. Game Server (Layer 2)
*   **Responsibility**:
    1.  **Authoritative Logic**: Validate movement, combat, RNG.
    2.  **Anti-Cheat**: Verify inputs against game rules.
    3.  **Broadcasting**: Send updated state to clients.
    4.  **Submission**: Submit valid actions/state updates to the Ephemeral Rollup sequencer.

#### C. Ephemeral Rollup (Layer 3 - The "MagicBlock" Layer)
*   **Responsibility**:
    1.  **High Throughput**: Execute transactions instantly (0ms block time).
    2.  **Gasless**: No SOL needed for game actions if sponsored.
    3.  **State Transition**: Apply game logic (defined in Anchor program) off-chain.

#### D. Anchor Program (Layer 4 - Settlement)
*   **Responsibility**:
    1.  **Account Structure**: Define `Player`, `GameState`, `Item` structs.
    2.  **Logic**: `initialize`, `register`, `delegate`, `undelegate`, `reward`.
    3.  **Security**: Verify PDA ownership and constraints.

## 3. Data Flow: The "Delegate -> Play -> Commit" Loop

1.  **Initialization**:
    *   User creates generic `Player` account on-chain (L1).
    *   User funds account with small SOL (rent).

2.  **Delegation (Enter Game)**:
    *   Client calls `delegate_player`.
    *   Ownership of `Player` PDA transfers to **Ephemeral Rollup Validator**.
    *   Account data is now "locked" on L1 and mutable on L2.

3.  **Gameplay (L2)**:
    *   Client sends signed actions to Ephemeral Validator (via RPC).
    *   Validator executes `reward_player` or `move_player` logic instantly.
    *   State (XP, Level) updates in milliseconds.
    *   **No L1 Transaction**.

4.  **Settlement (Exit Game)**:
    *   Client calls `undelegate_player`.
    *   Ephemeral Validator commits the final state back to L1.
    *   PDA ownership returns to User (or program).
    *   L1 reflects new XP/Level.

## 4. Generic Account Delegation Pattern

To make this SDK generic, we use the `ephemeral-rollups-sdk` macros. Any account can be delegated if it follows this pattern:

```rust
// In your Anchor Program (lib.rs)

#[delegate] // <--- The Magic!
#[derive(Accounts)]
pub struct DelegateYourStruct<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    #[account(
        mut,
        seeds = [b"your_seed", ...],
        bump,
        del // <--- Marks this specific account for delegation
    )]
    pub your_account: Account<'info, YourCustomStruct>,
    pub system_program: Program<'info, System>,
}

// In your Instruction
pub fn delegate_your_struct(ctx: Context<DelegateYourStruct>) -> Result<()> {
    let seeds = &[...];
    ctx.accounts.delegate_your_struct( // Generated method
        &ctx.accounts.payer,
        seeds,
        DelegateConfig::default()
    )?;
    Ok(())
}
```

**Key Benefit**: You can delegate *Inventory*, *Guilds*, *Matches*, or *World State* just by adding the `#[delegate]` macro and the `del` attribute.

## 5. Security & Trust

*   **Entropy**: Use `solana_program::keccak` or high-quality randomness in the *Game Server*, not on-chain if possible, or use verifiable randomness (VRF) if on-chain.
*   **Key Management**: The User *always* retains the ability to force-undelegate (after a timeout) if the rollup validator goes offline (SafetyNet).
*   **Authority**: The Game Server should be the only entity allowed to sign "Application" transactions if using a custodial model, or the Client signs if non-custodial.

---

**Next Steps for SDK**:
1.  Implement `delegate` function in TypeScript client.
2.  Implement `undelegate` function in TypeScript client.
3.  Add `waitForCommit` utility to track settlement.
