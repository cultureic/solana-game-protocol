import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { GameProtocol } from "../target/types/game_protocol";
import { GetCommitmentSignature } from "@magicblock-labs/ephemeral-rollups-sdk";

export interface GameProtocolConfig {
    connection?: anchor.web3.Connection;
    wallet?: anchor.Wallet;
    ephemeralEndpoint?: string;
}

export class GameProtocolSDK {
    baseProvider: anchor.AnchorProvider;
    ephemeralProvider: anchor.AnchorProvider;
    program: Program<GameProtocol>;

    // Default Devnet addresses for MagicBlock
    static readonly DEFAULT_EPHEMERAL_RPC = "https://devnet.magicblock.app/";
    static readonly DEFAULT_EPHEMERAL_WS = "wss://devnet.magicblock.app/";

    constructor(
        program: Program<GameProtocol>,
        baseProvider: anchor.AnchorProvider,
        config: GameProtocolConfig = {}
    ) {
        this.program = program;
        this.baseProvider = baseProvider;

        // Setup Ephemeral Provider (L2 connection)
        const endpoint = config.ephemeralEndpoint || GameProtocolSDK.DEFAULT_EPHEMERAL_RPC;
        const wsEndpoint = endpoint.replace('http', 'ws');

        const ephemeralConnection = new anchor.web3.Connection(endpoint, {
            wsEndpoint: wsEndpoint,
            commitment: "confirmed"
        });

        this.ephemeralProvider = new anchor.AnchorProvider(
            ephemeralConnection,
            baseProvider.wallet,
            { commitment: "confirmed" }
        );
    }

    /**
     * Delegates an account to the Ephemeral Rollup.
     * Transaction sent to BASE LAYER (L1).
     */
    async delegateAccount(
        accountPda: anchor.web3.PublicKey,
        seeds: Buffer[],
        commitFrequencyMs: number = 0,
        validator?: anchor.web3.PublicKey
    ): Promise<string> {
        const tx = await this.program.methods
            .delegatePlayer()
            .accounts({
                player: accountPda,
                payer: this.baseProvider.wallet.publicKey,
                systemProgram: anchor.web3.SystemProgram.programId,
            })
            .rpc();

        console.log(`Delegated account ${accountPda.toBase58()} in tx: ${tx}`);
        return tx;
    }

    /**
     * Executes a game action on the Ephemeral Rollup (L2).
     * Transaction sent to ROLLUP VALIDATOR.
     * ZERO GAS (if sponsored) or minimal fees.
     */
    async executeActionL2(
        methodName: string,
        params: any[],
        accounts: any
    ): Promise<string> {
        // Construct transaction for L2
        const methodBuilder = this.program.methods[methodName](...params)
            .accounts(accounts);

        let tx = await methodBuilder.transaction();

        // Context switch to L2
        tx.feePayer = this.ephemeralProvider.wallet.publicKey;
        const latestBlockhash = await this.ephemeralProvider.connection.getLatestBlockhash();
        tx.recentBlockhash = latestBlockhash.blockhash;

        // Sign with user wallet
        const signedTx = await this.ephemeralProvider.wallet.signTransaction(tx);

        // Send to L2
        const signature = await this.ephemeralProvider.sendAndConfirm(signedTx);

        console.log(`L2 Action ${methodName} executed: ${signature}`);
        return signature;
    }

    /**
     * Undelegates/Commits state back to Solana (L1).
     * Can be triggered on L1 (force undelegate) or via L2 commit logic.
     */
    async undelegate(
        accountPda: anchor.web3.PublicKey
    ): Promise<string> {
        const tx = await this.program.methods
            .undelegatePlayer()
            .accounts({
                player: accountPda,
                payer: this.baseProvider.wallet.publicKey,
            })
            .rpc();

        console.log(`Undelegated/Committed ${accountPda.toBase58()} in tx: ${tx}`);
        return tx;
    }

    /**
     * Helper to wait for the L2 state to be committed to L1.
     */
    async waitForCommitment(l2TxSignature: string): Promise<string | null> {
        return await GetCommitmentSignature(l2TxSignature, this.ephemeralProvider.connection);
    }
}
