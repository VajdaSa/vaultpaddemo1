import { NextRequest, NextResponse } from 'next/server';
import { getServiceSupabase } from '@/app/lib/supabase';

export async function GET(req: NextRequest) {
  const db = getServiceSupabase();
  const wallet = req.nextUrl.searchParams.get('wallet');
  const mint = req.nextUrl.searchParams.get('mint');

  if (!wallet) return NextResponse.json({ error: 'wallet required' }, { status: 400 });

  let query = db.from('buyer_locks').select('*').eq('buyer_wallet', wallet).order('created_at', { ascending: false });
  if (mint) query = query.eq('mint', mint);

  const { data, error } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json(data || []);
}

export async function POST(req: NextRequest) {
  const db = getServiceSupabase();
  const body = await req.json();

  // Action: claim a lock
  if (body.action === 'claim') {
    const { lockId, wallet } = body;
    const { data: lock } = await db.from('buyer_locks')
      .select('*').eq('id', lockId).eq('buyer_wallet', wallet).single();

    if (!lock) return NextResponse.json({ error: 'Lock not found' }, { status: 404 });
    if (lock.claimed) return NextResponse.json({ error: 'Already claimed' }, { status: 400 });
    if (new Date(lock.unlock_at) > new Date()) {
      return NextResponse.json({ error: 'Lock not expired yet' }, { status: 403 });
    }

    await db.from('buyer_locks').update({ claimed: true }).eq('id', lockId);
    return NextResponse.json({ success: true, message: 'Lock claimed. Tokens released.' });
  }

  // Action: flag same funder
  if (body.action === 'flag') {
    const { mint, walletA, walletB } = body;

    const { data: trackerA } = await db.from('wallet_trackers')
      .select('*').eq('mint', mint).eq('wallet', walletA).single();
    const { data: trackerB } = await db.from('wallet_trackers')
      .select('*').eq('mint', mint).eq('wallet', walletB).single();

    if (!trackerA || !trackerB) {
      return NextResponse.json({ error: 'Wallet trackers not found' }, { status: 404 });
    }
    if (trackerA.wallet === trackerB.wallet) {
      return NextResponse.json({ error: 'Must be different wallets' }, { status: 400 });
    }
    if (trackerA.funder !== trackerB.funder) {
      return NextResponse.json({ error: 'Wallets have different funders' }, { status: 400 });
    }

    // Flag both wallets
    await db.from('wallet_trackers').update({ flagged: true }).eq('mint', mint).eq('wallet', walletA);
    await db.from('wallet_trackers').update({ flagged: true }).eq('mint', mint).eq('wallet', walletB);

    return NextResponse.json({ success: true, message: 'Both wallets flagged for penalty locks' });
  }

  return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
}
