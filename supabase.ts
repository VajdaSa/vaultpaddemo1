import { createClient } from '@supabase/supabase-js';

// Client-side Supabase (read-only with anon key)
export const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);

// Server-side Supabase (full access with service key)
export function getServiceSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_KEY!
  );
}

/*
═══════════════════════════════════════════════════════════
  SUPABASE SETUP — Run this SQL in the Supabase SQL Editor
  (Dashboard → SQL Editor → New Query → paste → Run)
═══════════════════════════════════════════════════════════

-- Launches table
CREATE TABLE launches (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  mint TEXT UNIQUE NOT NULL,
  pool_address TEXT,
  name TEXT NOT NULL,
  ticker TEXT NOT NULL,
  description TEXT,
  uri TEXT,
  category TEXT NOT NULL CHECK (category IN ('meme', 'tech', 'cause', 'defi')),
  creator_wallet TEXT NOT NULL,
  fee_redirect_type TEXT CHECK (fee_redirect_type IN ('x', 'github', 'instagram')),
  fee_redirect_handle TEXT,
  charity_wallet TEXT,
  charity_authority TEXT,
  creator_lock_hours FLOAT,
  volume BIGINT DEFAULT 0,
  trade_count INT DEFAULT 0,
  penalty_locks INT DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Buyer locks table
CREATE TABLE buyer_locks (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  mint TEXT NOT NULL REFERENCES launches(mint),
  buyer_wallet TEXT NOT NULL,
  lock_id BIGINT NOT NULL,
  token_amount BIGINT NOT NULL,
  unlock_at TIMESTAMPTZ NOT NULL,
  is_penalty BOOLEAN DEFAULT FALSE,
  claimed BOOLEAN DEFAULT FALSE,
  tx_signature TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Wallet tracker (for same-funder detection + 4% cap)
CREATE TABLE wallet_trackers (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  mint TEXT NOT NULL REFERENCES launches(mint),
  wallet TEXT NOT NULL,
  funder TEXT,
  total_purchased BIGINT DEFAULT 0,
  flagged BOOLEAN DEFAULT FALSE,
  buy_count INT DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(mint, wallet)
);

-- Indexes
CREATE INDEX idx_locks_buyer ON buyer_locks(buyer_wallet, mint);
CREATE INDEX idx_locks_unclaimed ON buyer_locks(claimed, unlock_at);
CREATE INDEX idx_tracker_funder ON wallet_trackers(mint, funder);
CREATE INDEX idx_launches_category ON launches(category);

-- Enable Row Level Security
ALTER TABLE launches ENABLE ROW LEVEL SECURITY;
ALTER TABLE buyer_locks ENABLE ROW LEVEL SECURITY;
ALTER TABLE wallet_trackers ENABLE ROW LEVEL SECURITY;

-- Allow public reads
CREATE POLICY "Public read launches" ON launches FOR SELECT USING (true);
CREATE POLICY "Public read locks" ON buyer_locks FOR SELECT USING (true);
CREATE POLICY "Public read trackers" ON wallet_trackers FOR SELECT USING (true);

*/
