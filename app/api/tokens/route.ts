import { NextRequest, NextResponse } from 'next/server';
import { getServiceSupabase } from '@/app/lib/supabase';

export async function GET(req: NextRequest) {
  const db = getServiceSupabase();
  const mint = req.nextUrl.searchParams.get('mint');
  const category = req.nextUrl.searchParams.get('category');
  const search = req.nextUrl.searchParams.get('search');

  if (mint) {
    const { data, error } = await db.from('launches').select('*').eq('mint', mint).single();
    if (error) return NextResponse.json({ error: 'Not found' }, { status: 404 });

    // Get lock count for this token
    const { count: lockCount } = await db
      .from('buyer_locks')
      .select('*', { count: 'exact', head: true })
      .eq('mint', mint)
      .eq('is_penalty', true);

    return NextResponse.json({ ...data, penalty_locks: lockCount || 0 });
  }

  let query = db.from('launches').select('*').order('created_at', { ascending: false });

  if (category && category !== 'trending' && category !== 'new') {
    if (category === 'graduated') {
      // Would need on-chain check in production
    } else {
      query = query.eq('category', category);
    }
  }

  if (search) {
    query = query.or(`name.ilike.%${search}%,ticker.ilike.%${search}%,creator_wallet.ilike.%${search}%`);
  }

  const { data, error } = await query.limit(50);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json(data || []);
}
