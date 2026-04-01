import { NextRequest, NextResponse } from 'next/server';
import { Connection, Keypair, PublicKey, Transaction, SystemProgram, LAMPORTS_PER_SOL } from '@solana/web3.js';
import { DynamicBondingCurveClient } from '@meteora-ag/dynamic-bonding-curve-sdk';
import { getServiceSupabase } from '@/app/lib/supabase';
import { LAUNCH_COST, randomLockSeconds } from '@/app/lib/solana';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { name, ticker, description, uri, category, feeRedirectType, feeRedirectHandle, charityAuthority, creatorWallet } = body;

    if (!name || !ticker || !creatorWallet) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    const connection = new Connection(process.env.NEXT_PUBLIC_RPC_URL!, 'confirmed');
    const client = new DynamicBondingCurveClient(connection, 'confirmed');
    const configKey = process.env.NEXT_PUBLIC_DBC_CONFIG_KEY;

    // Generate a new token mint
    const baseMint = Keypair.generate();

    // Build the pool creation transaction
    // This creates the token + Meteora bonding curve pool in one tx
    let poolAddress = '';
    let txBase64 = '';

    if (configKey) {
      // Production: use Meteora DBC
      const createPoolParam = {
        baseMint: baseMint.publicKey,
        config: new PublicKey(configKey),
        name: name,
        symbol: ticker,
        uri: uri || `https://vaultpad.io/api/metadata/${baseMint.publicKey.toBase58()}`,
      };

      const result = await client.pool.createPool(createPoolParam);
      poolAddress = result.pool.toBase58();

      // Add platform fee transfer to the transaction
      result.transaction.add(
        SystemProgram.transfer({
          fromPubkey: new PublicKey(creatorWallet),
          toPubkey: new PublicKey(process.env.NEXT_PUBLIC_PLATFORM_WALLET!),
          lamports: Math.floor(LAUNCH_COST * LAMPORTS_PER_SOL),
        })
      );

      // Set recent blockhash
      const { blockhash } = await connection.getLatestBlockhash();
      result.transaction.recentBlockhash = blockhash;
      result.transaction.feePayer = new PublicKey(creatorWallet);

      // Partial sign with the mint keypair (server-side)
      result.transaction.partialSign(baseMint);

      txBase64 = result.transaction.serialize({ requireAllSignatures: false }).toString('base64');
    } else {
      // Devnet testing without DBC config: just build a transfer tx
      const tx = new Transaction();
      tx.add(
        SystemProgram.transfer({
          fromPubkey: new PublicKey(creatorWallet),
          toPubkey: new PublicKey(process.env.NEXT_PUBLIC_PLATFORM_WALLET || creatorWallet),
          lamports: Math.floor(LAUNCH_COST * LAMPORTS_PER_SOL),
        })
      );
      const { blockhash } = await connection.getLatestBlockhash();
      tx.recentBlockhash = blockhash;
      tx.feePayer = new PublicKey(creatorWallet);
      txBase64 = tx.serialize({ requireAllSignatures: false }).toString('base64');
      poolAddress = baseMint.publicKey.toBase58(); // placeholder
    }

    // Randomized creator lock (1-24h)
    const creatorLockHours = 1 + Math.random() * 23;

    // Charity wallet for cause tokens
    const charityWallet = category === 'cause' ? Keypair.generate().publicKey.toBase58() : null;

    // Store in database
    const db = getServiceSupabase();
    const { error: dbError } = await db.from('launches').insert({
      mint: baseMint.publicKey.toBase58(),
      pool_address: poolAddress,
      name,
      ticker,
      description,
      uri,
      category,
      creator_wallet: creatorWallet,
      fee_redirect_type: feeRedirectType,
      fee_redirect_handle: feeRedirectHandle,
      charity_wallet: charityWallet,
      charity_authority: category === 'cause' ? (charityAuthority || creatorWallet) : null,
      creator_lock_hours: creatorLockHours,
    });

    if (dbError) {
      console.error('DB error:', dbError);
      return NextResponse.json({ error: 'Database error' }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      transaction: txBase64,
      mint: baseMint.publicKey.toBase58(),
      poolAddress,
      charityWallet,
      creatorLockHours: creatorLockHours.toFixed(1),
    });

  } catch (error: any) {
    console.error('Launch error:', error);
    return NextResponse.json({ error: error.message || 'Launch failed' }, { status: 500 });
  }
}
