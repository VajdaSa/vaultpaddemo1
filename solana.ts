import { Connection, PublicKey, LAMPORTS_PER_SOL } from '@solana/web3.js';
import { DynamicBondingCurveClient } from '@meteora-ag/dynamic-bonding-curve-sdk';
import BN from 'bn.js';

// ─── Connection ─────────────────────────────────────────
export function getConnection(): Connection {
  return new Connection(
    process.env.NEXT_PUBLIC_RPC_URL || 'https://api.devnet.solana.com',
    'confirmed'
  );
}

// ─── Meteora DBC Client ─────────────────────────────────
export function getDBC(): DynamicBondingCurveClient {
  return new DynamicBondingCurveClient(getConnection(), 'confirmed');
}

// ─── Constants ──────────────────────────────────────────
export const PLATFORM_WALLET = new PublicKey(
  process.env.NEXT_PUBLIC_PLATFORM_WALLET || '11111111111111111111111111111111'
);

export const LAUNCH_COST = parseFloat(process.env.NEXT_PUBLIC_LAUNCH_COST || '2.5');

export const DBC_CONFIG_KEY = process.env.NEXT_PUBLIC_DBC_CONFIG_KEY
  ? new PublicKey(process.env.NEXT_PUBLIC_DBC_CONFIG_KEY)
  : null;

// ─── Lock durations (seconds) ───────────────────────────
export const BUYER_LOCK_MIN = 300;    // 5 min
export const BUYER_LOCK_MAX = 1800;   // 30 min
export const PENALTY_LOCK_MIN = 0;
export const PENALTY_LOCK_MAX = 259200; // 72 hours
export const MAX_WALLET_BPS = 400;    // 4%
export const TOKEN_SUPPLY = 1_000_000_000;
export const TOKEN_DECIMALS = 6;

// ─── Randomized lock duration ───────────────────────────
export function randomLockSeconds(isPenalty: boolean): number {
  const min = isPenalty ? PENALTY_LOCK_MIN : BUYER_LOCK_MIN;
  const max = isPenalty ? PENALTY_LOCK_MAX : BUYER_LOCK_MAX;
  return min + Math.floor(Math.random() * (max - min));
}

// ─── Format helpers ─────────────────────────────────────
export function lamportsToSol(lamports: number): number {
  return lamports / LAMPORTS_PER_SOL;
}

export function solToLamports(sol: number): number {
  return Math.floor(sol * LAMPORTS_PER_SOL);
}
