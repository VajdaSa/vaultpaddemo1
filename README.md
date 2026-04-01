# Vaultpad — Deployable Launchpad App

Full Next.js application for the Vaultpad protocol. Connects to Meteora's Dynamic Bonding Curve for token creation and trading. Anti-manipulation enforced via API + Supabase database.

## Deploy in 15 Minutes

### Step 1: Create a Supabase project (free)
1. Go to https://supabase.com → New Project
2. Copy your **Project URL** and **anon key** from Settings → API
3. Go to SQL Editor → New Query
4. Paste the SQL from `app/lib/supabase.ts` (the big comment block) → Run

### Step 2: Get a Solana RPC
- Free: https://www.helius.dev (sign up, get devnet URL)
- Or use the public endpoint: `https://api.devnet.solana.com`

### Step 3: Create a platform wallet
- Install Phantom (phantom.app)
- Create a wallet
- Copy the public key — this receives your 1% platform fees

### Step 4: Set up environment
```bash
cp .env.example .env.local
```
Fill in your values:
- `NEXT_PUBLIC_RPC_URL` — your Helius/Quicknode URL
- `NEXT_PUBLIC_PLATFORM_WALLET` — your Phantom public key
- `NEXT_PUBLIC_SUPABASE_URL` — from Supabase dashboard
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` — from Supabase dashboard
- `SUPABASE_SERVICE_KEY` — from Supabase Settings → API → service_role

### Step 5: Deploy to Vercel
1. Push this repo to GitHub
2. Go to https://vercel.com → Import Project → select your repo
3. Add all env vars from `.env.local` to Vercel's Environment Variables
4. Deploy

That's it. Your launchpad is live.

## What Works

- **Connect Phantom** → real wallet connection
- **Launch tokens** → calls Meteora DBC to create token + pool, Phantom signs the tx
- **Buy tokens** → SOL swap through Meteora, tokens escrowed with randomized lock
- **Lock management** → live countdown timers, claim when expired
- **Anti-sniper** → same-block detection (2+ buys in 2s = 72h penalty lock)
- **Anti-sybil** → funder tracking, flag_same_funder API
- **4% wallet cap** → enforced per buy
- **Creator blocked** → API rejects buys from creator wallet
- **Charity wallets** → auto-created for cause tokens, fees accumulate

## Architecture

```
Browser (Next.js)
├── Phantom wallet adapter (signs transactions)
├── /api/launch    → creates token via Meteora DBC SDK
├── /api/swap      → builds buy/sell tx + enforces locks/caps
├── /api/tokens    → fetches launch data from Supabase
├── /api/locks     → manages lock claims + sybil flagging
└── Supabase (Postgres)
    ├── launches        → token data
    ├── buyer_locks     → per-buy escrows with unlock times
    └── wallet_trackers → holdings + funder + flagged status
```

## For Mainnet

1. Set `NEXT_PUBLIC_NETWORK=mainnet-beta`
2. Use a paid RPC (Helius/Quicknode)
3. Create a Meteora DBC config key for your fee structure
4. Set `NEXT_PUBLIC_DBC_CONFIG_KEY` to your config
5. Fund your platform wallet with SOL for transaction fees
