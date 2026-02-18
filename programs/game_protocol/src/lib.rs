use anchor_lang::prelude::*;
use ephemeral_rollups_sdk::anchor::{delegate, commit};
use ephemeral_rollups_sdk::cpi::DelegateConfig;
use ephemeral_rollups_sdk::ephem::commit_and_undelegate_accounts;

declare_id!("AzSLUgqbnJnPCYELeBU2tfmidCthJbEAuc7LS7Gk5eo8");

#[program]
pub mod game_protocol {
    use super::*;

    pub fn initialize_game(ctx: Context<InitializeGame>, xp_per_action: u64) -> Result<()> {
        let game_config = &mut ctx.accounts.game_config;
        game_config.admin = ctx.accounts.admin.key();
        game_config.xp_per_action = xp_per_action;
        game_config.bump = ctx.bumps.game_config;
        Ok(())
    }

    pub fn register_player(ctx: Context<RegisterPlayer>) -> Result<()> {
        let player = &mut ctx.accounts.player;
        player.authority = ctx.accounts.user.key();
        player.xp = 0;
        player.level = 1;
        player.bump = ctx.bumps.player;
        Ok(())
    }

    pub fn reward_player(ctx: Context<RewardPlayer>) -> Result<()> {
        let player = &mut ctx.accounts.player;
        let game_config = &ctx.accounts.game_config;

        // Simple reward logic: add XP based on config
        player.xp = player.xp.checked_add(game_config.xp_per_action).ok_or(ErrorCode::Overflow)?;

        // Simple level logic (e.g., level up every 100 XP)
        if player.xp >= (player.level as u64) * 100 {
            player.level = player.level.checked_add(1).ok_or(ErrorCode::Overflow)?;
        }

        Ok(())
    }

    pub fn delegate_player(ctx: Context<DelegateInput>) -> Result<()> {
        // Seed for the PDA to delegate
        let pda_seeds = &[b"player", ctx.accounts.player.authority.as_ref()];
        
        // Initiate delegation using the generated method
        ctx.accounts.delegate_player(
            &ctx.accounts.payer,
            pda_seeds,
            DelegateConfig::default(),
        )?;
        Ok(())
    }

    pub fn undelegate_player(ctx: Context<UndelegateInput>) -> Result<()> {
        let player_info = ctx.accounts.player.to_account_info();
        let payer_info = ctx.accounts.payer.to_account_info();
        let magic_program_info = ctx.accounts.magic_program.to_account_info();
        
        // Construct vector of references to account infos
        let accounts = vec![&player_info];
        
        commit_and_undelegate_accounts(
            &payer_info,
            accounts,
            &ctx.accounts.magic_context,
            &magic_program_info,
        )?;
        Ok(())
    }
}

#[derive(Accounts)]
pub struct InitializeGame<'info> {
    #[account(
        init,
        payer = admin,
        space = 8 + 32 + 8 + 1, // discrim + pubkey + u64 + u8
        seeds = [b"game_config"],
        bump
    )]
    pub game_config: Account<'info, GameConfig>,
    #[account(mut)]
    pub admin: Signer<'info>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct RegisterPlayer<'info> {
    #[account(
        init,
        payer = user,
        space = 8 + 32 + 8 + 1 + 1, // discrim + pubkey + u64 + u8 + u8
        seeds = [b"player", user.key().as_ref()],
        bump
    )]
    pub player: Account<'info, Player>,
    #[account(mut)]
    pub user: Signer<'info>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct RewardPlayer<'info> {
    #[account(
        mut,
        seeds = [b"player", authority.key().as_ref()],
        bump = player.bump,
        has_one = authority,
    )]
    pub player: Account<'info, Player>,
    pub authority: Signer<'info>,
    #[account(
        seeds = [b"game_config"],
        bump = game_config.bump,
    )]
    pub game_config: Account<'info, GameConfig>,
}

// Delegation Structs
#[delegate]
#[derive(Accounts)]
pub struct DelegateInput<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    #[account(
        mut,
        seeds = [b"player", player.authority.as_ref()],
        bump = player.bump,
        constraint = player.authority == payer.key(),
        del // Mark for delegation capability
    )]
    pub player: Account<'info, Player>,
    pub system_program: Program<'info, System>,
    // delegation_program and owner_program are added by the macro
}

#[commit]
#[derive(Accounts)]
pub struct UndelegateInput<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    #[account(
        mut,
        seeds = [b"player", player.authority.as_ref()],
        bump = player.bump,
        constraint = player.authority == payer.key(),
    )]
    pub player: Account<'info, Player>,
    // magic_program and magic_context are added by the macro
    pub system_program: Program<'info, System>,
}

#[account]
pub struct GameConfig {
    pub admin: Pubkey,
    pub xp_per_action: u64,
    pub bump: u8,
}

#[account]
pub struct Player {
    pub authority: Pubkey,
    pub xp: u64,
    pub level: u8,
    pub bump: u8,
}

#[error_code]
pub enum ErrorCode {
    #[msg("Arithmetic Overflow")]
    Overflow,
}
