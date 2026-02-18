import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { GameProtocol } from "../target/types/game_protocol";
import { GameProtocolSDK } from "../app/game_protocol_sdk";

/**
 * Complete workflow example demonstrating the full delegation cycle:
 * 1. Initialize game config
 * 2. Register a player
 * 3. Delegate player to Ephemeral Rollup (L2)
 * 4. Execute game actions on L2 (instant, gasless)
 * 5. Undelegate and settle back to L1
 */

async function main() {
    // Setup
    const provider = anchor.AnchorProvider.env();
    anchor.setProvider(provider);
    const program = anchor.workspace.GameProtocol as Program<GameProtocol>;
    const sdk = new GameProtocolSDK(program, provider);

    console.log("🎮 Game Protocol - Full Delegation Workflow\n");
    console.log("Provider:", provider.connection.rpcEndpoint);
    console.log("Wallet:", provider.wallet.publicKey.toBase58());
    console.log("Program ID:", program.programId.toBase58());
    console.log("\n" + "=".repeat(60) + "\n");

    // Step 1: Initialize Game Config (if not already done)
    const [gameConfigPda] = anchor.web3.PublicKey.findProgramAddressSync(
        [Buffer.from("game_config")],
        program.programId
    );

    try {
        const config = await program.account.gameConfig.fetch(gameConfigPda);
        console.log("✅ Game config already initialized");
        console.log("   Admin:", config.admin.toBase58());
        console.log("   XP per action:", config.xpPerAction.toString());
    } catch (e) {
        console.log("📝 Initializing game config...");
        const tx = await program.methods
            .initializeGame(new anchor.BN(10))
            .accounts({
                gameConfig: gameConfigPda,
                admin: provider.wallet.publicKey,
                systemProgram: anchor.web3.SystemProgram.programId,
            })
            .rpc();
        console.log("✅ Game initialized! TX:", tx);
    }

    console.log("\n" + "=".repeat(60) + "\n");

    // Step 2: Register Player
    const user = anchor.web3.Keypair.generate();
    const [playerPda] = anchor.web3.PublicKey.findProgramAddressSync(
        [Buffer.from("player"), user.publicKey.toBuffer()],
        program.programId
    );

    console.log("👤 Registering player...");
    console.log("   User pubkey:", user.publicKey.toBase58());
    console.log("   Player PDA:", playerPda.toBase58());

    // Airdrop SOL to user
    console.log("   Requesting airdrop...");
    try {
        const airdropSig = await provider.connection.requestAirdrop(
            user.publicKey,
            1 * anchor.web3.LAMPORTS_PER_SOL
        );
        await provider.connection.confirmTransaction(airdropSig);
        console.log("   ✅ Airdrop confirmed");
    } catch (e) {
        console.log("   ⚠️  Airdrop failed (rate limit), continuing anyway...");
    }

    const registerTx = await program.methods
        .registerPlayer()
        .accounts({
            player: playerPda,
            user: user.publicKey,
            systemProgram: anchor.web3.SystemProgram.programId,
        })
        .signers([user])
        .rpc();

    console.log("✅ Player registered! TX:", registerTx);

    let player = await program.account.player.fetch(playerPda);
    console.log("   Initial state:");
    console.log("   - XP:", player.xp.toString());
    console.log("   - Level:", player.level);

    console.log("\n" + "=".repeat(60) + "\n");

    // Step 3: Delegate to Ephemeral Rollup (L1 Transaction)
    console.log("🚀 STEP 3: Delegating player to Ephemeral Rollup (L2)...");
    console.log("   This transaction happens on Solana L1");
    console.log("   It transfers account control to the MagicBlock validator");

    try {
        const delegateTx = await sdk.delegateAccount(
            playerPda,
            [Buffer.from("player"), user.publicKey.toBuffer()]
        );
        console.log("✅ Delegation successful! TX:", delegateTx);
        console.log("   Account is now on L2 (Ephemeral Rollup)");
    } catch (e) {
        console.log("⚠️  Delegation failed (expected in test environment):");
        console.log("   ", e.message);
        console.log("   This is normal if not connected to a real MagicBlock validator");
        console.log("   Continuing with L1 actions for demonstration...\n");
    }

    console.log("\n" + "=".repeat(60) + "\n");

    // Step 4: Execute Game Actions
    console.log("🎯 STEP 4: Executing game actions...");
    console.log("   In production, these would be L2 transactions (instant, gasless)");
    console.log("   For this demo, we'll execute on L1\n");

    // Reward player (normally this would be on L2)
    console.log("   Rewarding player...");
    const rewardTx = await program.methods
        .rewardPlayer()
        .accounts({
            player: playerPda,
            authority: user.publicKey,
            gameConfig: gameConfigPda,
        })
        .signers([user])
        .rpc();

    console.log("✅ Reward applied! TX:", rewardTx);

    player = await program.account.player.fetch(playerPda);
    console.log("   Updated state:");
    console.log("   - XP:", player.xp.toString());
    console.log("   - Level:", player.level);

    console.log("\n" + "=".repeat(60) + "\n");

    // Step 5: Undelegate (Settlement to L1)
    console.log("🏁 STEP 5: Undelegating (Settlement to L1)...");
    console.log("   This commits the final state back to Solana");
    console.log("   All XP and level changes are now permanent on-chain");

    try {
        const undelegateTx = await sdk.undelegate(playerPda);
        console.log("✅ Undelegation successful! TX:", undelegateTx);
        console.log("   Account is now back on L1 with settled state");
    } catch (e) {
        console.log("⚠️  Undelegation failed (expected in test environment):");
        console.log("   ", e.message);
        console.log("   In production, this would commit L2 state to L1");
    }

    console.log("\n" + "=".repeat(60) + "\n");

    // Final verification
    console.log("📊 Final Verification:");
    player = await program.account.player.fetch(playerPda);
    console.log("   Player PDA:", playerPda.toBase58());
    console.log("   Authority:", player.authority.toBase58());
    console.log("   Final XP:", player.xp.toString());
    console.log("   Final Level:", player.level);

    console.log("\n" + "=".repeat(60));
    console.log("\n✨ Workflow Complete!\n");
    console.log("📚 Key Takeaways:");
    console.log("   1. Delegation moves accounts to L2 for instant transactions");
    console.log("   2. Game actions on L2 have zero gas and millisecond latency");
    console.log("   3. Undelegation settles final state back to Solana L1");
    console.log("   4. Users retain ownership throughout the entire process");
    console.log("\n💡 Next Steps:");
    console.log("   - Deploy to devnet: anchor deploy --provider.cluster devnet");
    console.log("   - Test with real MagicBlock validator");
    console.log("   - Integrate with Unity/Unreal clients (see docs/NON_JS_CLIENTS.md)");
    console.log("\n");
}

main()
    .then(() => process.exit(0))
    .catch((error) => {
        console.error("\n❌ Error:", error);
        process.exit(1);
    });
