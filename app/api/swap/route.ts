import { NextRequest, NextResponse } from 'next/server';
import { Connection, PublicKey, LAMPORTS_PER_SOL } from '@solana/web3.js';
import { DynamicBondingCurveClient } from '@meteora-ag/dynamic-bonding-curve-sdk';
import BN from 'bn.js';
import { getServiceSupabase } from '@/app/lib/supabase';
import { randomLockSeconds, MAX_WALLET_BPS, TOKEN_SUPPLY, TOKEN_DECIMALS } from '@/app/lib/solana';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { action, mint, walletAddress, amountSol, amountTokens, funderWallet } = body;

    if (!mint || !walletAddress) {
      return NextResponse.json({ error: 'Missing fields' }, { status: 400 });
    }

    const db = getServiceSupabase();
    const connection = new Connection(process.env.NEXT_PUBLIC_RPC_URL!, 'confirmed');
    const client = new DynamicBondingCurveClient(connection, 'confirmed');

    // Get launch data
    const { data: launch } = await db.from('launches').select('*').eq('mint', mint).single();
    if (!launch) return NextResponse.json({ error: 'Token not found' }, { status: 404 });

    if (action === 'buy') {
      // ═══ ANTI-MANIPULATION CHECKS ═══

      // 1. Creator cannot buy
      if (walletAddress === launch.creator_wallet) {
        return NextResponse.json({ error: 'Creator cannot buy their own token' }, { status: 403 });
      }

      // 2. Get or create wallet tracker
      let { data: tracker } = await db
        .from('wallet_trackers')
        .select('*')
        .eq('mint', mint)
        .eq('wallet', walletAddress)
        .single();

      if (!tracker) {
        const { data: newTracker } = await db.from('wallet_trackers').insert({
          mint, wallet: walletAddress, funder: funderWallet || walletAddress,
          total_purchased: 0, flagged: false, buy_count: 0,
        }).select().single();
        tracker = newTracker;
      }

      // 3. Check 4% wallet cap
      const maxTokens = TOKEN_SUPPLY * Math.pow(10, TOKEN_DECIMALS) * MAX_WALLET_BPS / 10000;
      const estimatedTokens = amountSol * 0.98 * 1e6 * 1000; // rough estimate
      if ((tracker?.total_purchased || 0) + estimatedTokens > maxTokens) {
        return NextResponse.json({ error: 'Would exceed 4% max wallet cap' }, { status: 403 });
      }

      // 4. Same-block detection (check if another wallet bought in last 2 seconds)
      const twoSecondsAgo = new Date(Date.now() - 2000).toISOString();
      const { count: recentBuys } = await db
        .from('buyer_locks')
        .select('*', { count: 'exact', head: true })
        .eq('mint', mint)
        .neq('buyer_wallet', walletAddress)
        .gte('created_at', twoSecondsAgo);

      const isSameBlock = (recentBuys || 0) >= 1;

      // 5. Check if wallet is flagged (same-funder)
      const isFlagged = tracker?.flagged || false;

      const isPenalty = isSameBlock || isFlagged;
      const lockSeconds = randomLockSeconds(isPenalty);
      const unlockAt = new Date(Date.now() + lockSeconds * 1000).toISOString();

      // Build swap transaction via Meteora
      let txBase64 = '';
      if (launch.pool_address && process.env.NEXT_PUBLIC_DBC_CONFIG_KEY) {
        const pool = new PublicKey(launch.pool_address);
        const swapTx = await client.pool.swap({
          amountIn: new BN(Math.floor(amountSol * LAMPORTS_PER_SOL)),
          minimumAmountOut: new BN(0),
          swapBaseForQuote: false,
          owner: new PublicKey(walletAddress),
          pool,
          referralTokenAccount: null,
        });
        const { blockhash } = await connection.getLatestBlockhash();
        swapTx.recentBlockhash = blockhash;
        swapTx.feePayer = new PublicKey(walletAddress);
        txBase64 = swapTx.serialize({ requireAllSignatures: false }).toString('base64');
      }

      // Get next lock ID
      const { count: lockCount } = await db
        .from('buyer_locks')
        .select('*', { count: 'exact', head: true })
        .eq('mint', mint);

      // Store lock
      await db.from('buyer_locks').insert({
        mint,
        buyer_wallet: walletAddress,
        lock_id: (lockCount || 0) + 1,
        token_amount: Math.floor(estimatedTokens),
        unlock_at: unlockAt,
        is_penalty: isPenalty,
        claimed: false,
      });

      // Update wallet tracker
      await db.from('wallet_trackers').update({
        total_purchased: (tracker?.total_purchased || 0) + Math.floor(estimatedTokens),
        buy_count: (tracker?.buy_count || 0) + 1,
      }).eq('mint', mint).eq('wallet', walletAddress);

      // Update launch stats
      await db.from('launches').update({
        trade_count: (launch.trade_count || 0) + 1,
        volume: (launch.volume || 0) + Math.floor(amountSol * LAMPORTS_PER_SOL),
        penalty_locks: isPenalty ? (launch.penalty_locks || 0) + 1 : launch.penalty_locks,
      }).eq('mint', mint);

      return NextResponse.json({
        success: true,
        transaction: txBase64 || null,
        lockId: (lockCount || 0) + 1,
        lockSeconds,
        unlockAt,
        isPenalty,
        isSameBlock,
        isFlagged,
        estimatedTokens: Math.floor(estimatedTokens),
      });
    }

    if (action === 'sell') {
      // Check seller has claimed tokens (not in lock)
      // In production: verify on-chain token balance
      let txBase64 = '';
      if (launch.pool_address && process.env.NEXT_PUBLIC_DBC_CONFIG_KEY) {
        const pool = new PublicKey(launch.pool_address);
        const swapTx = await client.pool.swap({
          amountIn: new BN(Math.floor(amountTokens)),
          minimumAmountOut: new BN(0),
          swapBaseForQuote: true,
          owner: new PublicKey(walletAddress),
          pool,
          referralTokenAccount: null,
        });
        const { blockhash } = await connection.getLatestBlockhash();
        swapTx.recentBlockhash = blockhash;
        swapTx.feePayer = new PublicKey(walletAddress);
        txBase64 = swapTx.serialize({ requireAllSignatures: false }).toString('base64');
      }

      return NextResponse.json({ success: true, transaction: txBase64 || null });
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  } catch (error: any) {
    console.error('Swap error:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
