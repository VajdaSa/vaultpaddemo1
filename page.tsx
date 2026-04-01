'use client';
import { useState, useEffect, useCallback } from 'react';
import { useWallet } from '@solana/wallet-adapter-react';
import { WalletMultiButton } from '@solana/wallet-adapter-react-ui';
import { Connection, Transaction } from '@solana/web3.js';

// ─── API helpers ────────────────────────────────────────
async function api(path: string, opts?: any) {
  const res = await fetch(path, opts);
  return res.json();
}

async function fetchTokens(category?: string, search?: string) {
  const params = new URLSearchParams();
  if (category) params.set('category', category);
  if (search) params.set('search', search);
  return api(`/api/tokens?${params}`);
}

async function fetchLocks(wallet: string) {
  return api(`/api/locks?wallet=${wallet}`);
}

// ─── Format helpers ─────────────────────────────────────
function fmt(n: number) { if (n >= 1e6) return '$' + (n / 1e6).toFixed(2) + 'M'; if (n >= 1e3) return '$' + (n / 1e3).toFixed(1) + 'K'; return '$' + n; }

function timeLeft(unlockAt: string) {
  const diff = (new Date(unlockAt).getTime() - Date.now()) / 1000;
  if (diff <= 0) return 'Ready';
  if (diff > 86400) return Math.floor(diff / 86400) + 'd ' + Math.floor((diff % 86400) / 3600) + 'h';
  if (diff > 3600) return Math.floor(diff / 3600) + 'h ' + Math.floor((diff % 3600) / 60) + 'm';
  return Math.floor(diff / 60) + 'm ' + Math.floor(diff % 60) + 's';
}

const CATEGORIES = [
  { key: 'trending', label: '🔥 Trending' }, { key: 'new', label: '🆕 New' },
  { key: 'graduated', label: '🚀 Graduated' }, { key: 'cause', label: '💚 Causes' },
  { key: 'meme', label: '🤪 Memes' }, { key: 'tech', label: '💻 Tech' }, { key: 'defi', label: '⚡ DeFi' },
];

// ─── Main Page ──────────────────────────────────────────
export default function Home() {
  const wallet = useWallet();
  const [page, setPage] = useState('explore');
  const [tokens, setTokens] = useState<any[]>([]);
  const [locks, setLocks] = useState<any[]>([]);
  const [selectedToken, setSelectedToken] = useState<any>(null);
  const [showLaunch, setShowLaunch] = useState(false);
  const [activeCat, setActiveCat] = useState('trending');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);

  // Refresh timer for locks
  useEffect(() => { const i = setInterval(() => setTick(t => t + 1), 1000); return () => clearInterval(i); }, []);

  // Load tokens
  useEffect(() => {
    setLoading(true);
    fetchTokens(activeCat !== 'trending' && activeCat !== 'new' ? activeCat : undefined, search || undefined)
      .then(data => { if (Array.isArray(data)) setTokens(data); setLoading(false); })
      .catch(() => setLoading(false));
  }, [activeCat, search]);

  // Load locks when wallet connects
  useEffect(() => {
    if (wallet.publicKey) {
      fetchLocks(wallet.publicKey.toBase58()).then(data => { if (Array.isArray(data)) setLocks(data); });
    }
  }, [wallet.publicKey, tick]);

  // ─── Buy handler ────────────────────────────────────
  async function handleBuy(mint: string, amountSol: number) {
    if (!wallet.publicKey || !wallet.signTransaction) return { error: 'Connect wallet first' };

    const result = await api('/api/swap', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'buy',
        mint,
        walletAddress: wallet.publicKey.toBase58(),
        amountSol,
        funderWallet: wallet.publicKey.toBase58(),
      }),
    });

    if (result.error) return result;

    // If there's a transaction to sign, sign and send it
    if (result.transaction) {
      try {
        const connection = new Connection(process.env.NEXT_PUBLIC_RPC_URL || 'https://api.devnet.solana.com');
        const tx = Transaction.from(Buffer.from(result.transaction, 'base64'));
        const signed = await wallet.signTransaction(tx);
        const sig = await connection.sendRawTransaction(signed.serialize());
        await connection.confirmTransaction(sig);
        result.txSignature = sig;
      } catch (e: any) {
        return { error: 'Transaction failed: ' + e.message };
      }
    }

    // Refresh locks
    if (wallet.publicKey) {
      const newLocks = await fetchLocks(wallet.publicKey.toBase58());
      if (Array.isArray(newLocks)) setLocks(newLocks);
    }

    return result;
  }

  // ─── Claim lock handler ─────────────────────────────
  async function handleClaim(lockId: string) {
    if (!wallet.publicKey) return;
    const result = await api('/api/locks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'claim', lockId, wallet: wallet.publicKey.toBase58() }),
    });
    if (result.success) {
      const newLocks = await fetchLocks(wallet.publicKey.toBase58());
      if (Array.isArray(newLocks)) setLocks(newLocks);
    }
    return result;
  }

  // ─── Launch handler ─────────────────────────────────
  async function handleLaunch(params: any) {
    if (!wallet.publicKey || !wallet.signTransaction) return { error: 'Connect wallet' };

    const result = await api('/api/launch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...params, creatorWallet: wallet.publicKey.toBase58() }),
    });

    if (result.error) return result;

    if (result.transaction) {
      try {
        const connection = new Connection(process.env.NEXT_PUBLIC_RPC_URL || 'https://api.devnet.solana.com');
        const tx = Transaction.from(Buffer.from(result.transaction, 'base64'));
        const signed = await wallet.signTransaction(tx);
        const sig = await connection.sendRawTransaction(signed.serialize());
        await connection.confirmTransaction(sig);
      } catch (e: any) {
        return { error: 'Transaction failed: ' + e.message };
      }
    }

    // Refresh tokens
    const newTokens = await fetchTokens();
    if (Array.isArray(newTokens)) setTokens(newTokens);
    return result;
  }

  const unclaimedLocks = locks.filter(l => !l.claimed).length;

  return (
    <div style={{ minHeight: '100vh' }}>
      {/* Header */}
      <header style={{ background: '#fff', borderBottom: '1px solid #f0f0f0', position: 'sticky', top: 0, zIndex: 50 }}>
        <div style={{ maxWidth: 1100, margin: '0 auto', padding: '0 24px', display: 'flex', alignItems: 'center', height: 60, gap: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }} onClick={() => { setPage('explore'); setActiveCat('trending'); }}>
            <div style={{ width: 32, height: 32, borderRadius: 10, background: '#111', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontSize: 15, fontWeight: 900 }}>V</div>
            <span style={{ fontWeight: 800, fontSize: 18, color: '#111' }}>vaultpad</span>
          </div>
          <nav style={{ display: 'flex', gap: 2 }}>
            {[{ k: 'explore', l: 'Explore' }, { k: 'locks', l: `🔒 Locks${unclaimedLocks > 0 ? ` (${unclaimedLocks})` : ''}` }].map(n => (
              <button key={n.k} onClick={() => setPage(n.k)}
                style={{ padding: '8px 14px', borderRadius: 10, border: 'none', fontSize: 13, fontWeight: 600, cursor: 'pointer',
                  background: page === n.k ? '#f5f5f5' : 'transparent', color: page === n.k ? '#111' : '#9ca3af' }}>{n.l}</button>
            ))}
          </nav>
          <div style={{ flex: 1, maxWidth: 340, position: 'relative' }}>
            <input value={search} onChange={e => { setSearch(e.target.value); setPage('explore'); }}
              placeholder="Search tokens..."
              style={{ width: '100%', padding: '9px 14px', background: '#f5f5f5', border: '2px solid transparent', borderRadius: 12, fontSize: 13, color: '#111', outline: 'none' }} />
          </div>
          <div style={{ display: 'flex', gap: 8, marginLeft: 'auto' }}>
            <button onClick={() => setShowLaunch(true)}
              style={{ padding: '9px 18px', borderRadius: 12, border: 'none', fontSize: 13, fontWeight: 700, cursor: 'pointer', background: '#111', color: '#fff' }}>Launch</button>
            <WalletMultiButton style={{ borderRadius: 12, height: 38, fontSize: 13 }} />
          </div>
        </div>
      </header>

      <main style={{ maxWidth: 1100, margin: '0 auto', padding: '24px 24px 64px' }}>
        {/* Explore */}
        {page === 'explore' && (
          <div>
            <div style={{ display: 'flex', gap: 8, marginBottom: 24, overflowX: 'auto' }}>
              {CATEGORIES.map(c => (
                <button key={c.key} onClick={() => { setActiveCat(c.key); setSearch(''); }}
                  style={{ padding: '8px 16px', borderRadius: 20, border: 'none', fontSize: 12, fontWeight: 600, cursor: 'pointer', whiteSpace: 'nowrap',
                    background: activeCat === c.key ? '#111' : '#fff', color: activeCat === c.key ? '#fff' : '#666',
                    boxShadow: activeCat === c.key ? 'none' : '0 1px 3px rgba(0,0,0,0.06)' }}>{c.label}</button>
              ))}
            </div>

            {loading && <div style={{ textAlign: 'center', padding: 60, color: '#ccc' }}>Loading...</div>}

            {!loading && tokens.length === 0 && (
              <div style={{ textAlign: 'center', padding: 60 }}>
                <div style={{ fontSize: 40, marginBottom: 12 }}>🚀</div>
                <div style={{ fontSize: 15, fontWeight: 600, color: '#666' }}>No tokens yet. Be the first to launch!</div>
                <button onClick={() => setShowLaunch(true)}
                  style={{ marginTop: 16, padding: '12px 24px', borderRadius: 12, border: 'none', background: '#111', color: '#fff', fontSize: 14, fontWeight: 700, cursor: 'pointer' }}>
                  Launch a Token</button>
              </div>
            )}

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
              {tokens.map((t: any) => (
                <div key={t.id || t.mint} onClick={() => setSelectedToken(t)}
                  style={{ background: '#fff', borderRadius: 16, border: t.category === 'cause' ? '1px solid #d1fae5' : '1px solid #f0f0f0', padding: 20, cursor: 'pointer',
                    transition: 'all 0.2s' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
                    <div>
                      <span style={{ fontWeight: 700, fontSize: 15, color: '#111' }}>{t.name}</span>
                      <span style={{ fontSize: 12, color: '#9ca3af', marginLeft: 6 }}>${t.ticker}</span>
                      {t.category === 'cause' && <span style={{ fontSize: 9, padding: '2px 6px', borderRadius: 4, background: '#ecfdf5', color: '#059669', fontWeight: 700, marginLeft: 6 }}>CAUSE</span>}
                    </div>
                    <span style={{ fontSize: 10, padding: '3px 8px', borderRadius: 6, background: '#f0f0ff', color: '#6366f1', fontWeight: 600 }}>4% max</span>
                  </div>
                  <p style={{ fontSize: 13, color: '#6b7280', lineHeight: 1.5, marginBottom: 12 }}>{t.description}</p>
                  <div style={{ display: 'flex', gap: 12, fontSize: 11, color: '#9ca3af' }}>
                    <span>Trades: {t.trade_count || 0}</span>
                    <span>{t.category}</span>
                    {(t.penalty_locks || 0) > 0 && <span style={{ color: '#dc2626' }}>⚠ {t.penalty_locks} snipers caught</span>}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Locks Page */}
        {page === 'locks' && (
          <div>
            <h2 style={{ fontSize: 22, fontWeight: 800, color: '#111', marginBottom: 6 }}>My Token Locks</h2>
            <p style={{ fontSize: 14, color: '#9ca3af', marginBottom: 24 }}>Every buy creates a lock. Claim when the timer expires.</p>

            {!wallet.publicKey && (
              <div style={{ textAlign: 'center', padding: 60, color: '#666' }}>
                <div style={{ fontSize: 40, marginBottom: 12 }}>🔌</div>
                <div style={{ fontSize: 15, fontWeight: 600 }}>Connect your wallet to see your locks</div>
              </div>
            )}

            {wallet.publicKey && locks.length === 0 && (
              <div style={{ textAlign: 'center', padding: 60, color: '#ccc' }}>No locks yet. Buy some tokens!</div>
            )}

            {locks.map((l: any) => {
              const ready = new Date(l.unlock_at) <= new Date();
              return (
                <div key={l.id} style={{ background: '#fff', border: l.is_penalty ? '1px solid #fecaca' : '1px solid #f0f0f0', borderRadius: 14, padding: 18, marginBottom: 12 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div>
                      <div style={{ fontSize: 15, fontWeight: 700, color: '#111' }}>Lock #{l.lock_id} — {l.mint?.slice(0, 8)}...</div>
                      <div style={{ fontSize: 13, color: '#6b7280', marginTop: 4 }}>{(l.token_amount / 1e6).toFixed(1)}M tokens</div>
                      {l.is_penalty && <div style={{ fontSize: 11, color: '#dc2626', marginTop: 4 }}>⚠ Penalty lock (same-block or flagged)</div>}
                      {ready && !l.claimed && <span style={{ fontSize: 11, fontWeight: 600, color: '#059669' }}>✓ Ready to claim</span>}
                      {!ready && !l.claimed && <span style={{ fontSize: 11, fontWeight: 600, color: '#b45309' }}>🔒 {timeLeft(l.unlock_at)}</span>}
                      {l.claimed && <span style={{ fontSize: 11, fontWeight: 600, color: '#059669' }}>✓ Claimed</span>}
                    </div>
                    {ready && !l.claimed && (
                      <button onClick={() => handleClaim(l.id)}
                        style={{ padding: '10px 24px', borderRadius: 10, border: 'none', background: '#10b981', color: '#fff', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>
                        Claim</button>
                    )}
                    {!ready && !l.claimed && (
                      <div style={{ fontSize: 20, fontWeight: 800, color: l.is_penalty ? '#dc2626' : '#111', fontFamily: 'monospace' }}>{timeLeft(l.unlock_at)}</div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>

      {/* Trade Drawer */}
      {selectedToken && (
        <TradeDrawer token={selectedToken} onClose={() => setSelectedToken(null)} onBuy={handleBuy} walletConnected={!!wallet.publicKey} />
      )}

      {/* Launch Modal */}
      {showLaunch && (
        <LaunchModal onClose={() => setShowLaunch(false)} onLaunch={handleLaunch} walletConnected={!!wallet.publicKey} />
      )}
    </div>
  );
}

// ─── Trade Drawer Component ─────────────────────────────
function TradeDrawer({ token: t, onClose, onBuy, walletConnected }: any) {
  const [tab, setTab] = useState('buy');
  const [amount, setAmount] = useState('');
  const [result, setResult] = useState<any>(null);
  const [busy, setBusy] = useState(false);

  async function handleSubmit() {
    if (!parseFloat(amount)) return;
    setBusy(true);
    const res = await onBuy(t.mint, parseFloat(amount));
    setResult(res);
    setBusy(false);
    setAmount('');
  }

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 100, display: 'flex', justifyContent: 'flex-end' }} onClick={onClose}>
      <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.3)', backdropFilter: 'blur(4px)' }} />
      <div onClick={e => e.stopPropagation()}
        style={{ position: 'relative', width: 420, maxWidth: '100%', height: '100%', background: '#fff', boxShadow: '-8px 0 40px rgba(0,0,0,0.1)', overflowY: 'auto' }}>

        <div style={{ padding: '24px 24px 20px', borderBottom: '1px solid #f0f0f0' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 16 }}>
            <button onClick={onClose} style={{ background: '#f5f5f5', border: 'none', borderRadius: 10, width: 36, height: 36, cursor: 'pointer', fontSize: 16, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>✕</button>
          </div>
          <h3 style={{ fontSize: 20, fontWeight: 800, color: '#111' }}>{t.name} <span style={{ color: '#9ca3af', fontSize: 14 }}>${t.ticker}</span></h3>
          <p style={{ fontSize: 13, color: '#6b7280', marginTop: 8 }}>{t.description}</p>
        </div>

        <div style={{ padding: '14px 24px', borderBottom: '1px solid #f0f0f0' }}>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 10, padding: '4px 8px', borderRadius: 6, background: '#f0f0ff', color: '#6366f1', fontWeight: 600 }}>🔒 5-30min lock per buy</span>
            <span style={{ fontSize: 10, padding: '4px 8px', borderRadius: 6, background: '#f0f0ff', color: '#6366f1', fontWeight: 600 }}>📊 4% max wallet</span>
            <span style={{ fontSize: 10, padding: '4px 8px', borderRadius: 6, background: '#f0f0ff', color: '#6366f1', fontWeight: 600 }}>🚫 Creator blocked</span>
          </div>
        </div>

        {t.charity_wallet && (
          <div style={{ padding: '14px 24px', borderBottom: '1px solid #f0f0f0' }}>
            <div style={{ background: '#ecfdf5', border: '1px solid #d1fae5', borderRadius: 12, padding: 14 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: '#065f46' }}>💚 Charity Wallet</div>
              <div style={{ fontSize: 11, color: '#059669', marginTop: 4 }}>1% of every trade goes to {t.charity_authority || 'the cause'}</div>
              <div style={{ fontSize: 10, fontFamily: 'monospace', color: '#6b7280', marginTop: 4 }}>{t.charity_wallet}</div>
            </div>
          </div>
        )}

        <div style={{ padding: '20px 24px' }}>
          <div style={{ display: 'flex', gap: 4, background: '#f5f5f5', borderRadius: 12, padding: 4, marginBottom: 16 }}>
            {['buy', 'sell'].map(tb => (
              <button key={tb} onClick={() => { setTab(tb); setResult(null); }}
                style={{ flex: 1, padding: '10px 0', borderRadius: 10, border: 'none', fontSize: 14, fontWeight: 700, cursor: 'pointer',
                  background: tab === tb ? (tb === 'buy' ? '#111' : '#ef4444') : 'transparent', color: tab === tb ? '#fff' : '#9ca3af' }}>
                {tb === 'buy' ? 'Buy' : 'Sell'}</button>
            ))}
          </div>

          {tab === 'buy' && (
            <div>
              <div style={{ background: '#fffbeb', border: '1px solid #fef3c7', borderRadius: 10, padding: 12, marginBottom: 16, fontSize: 11, color: '#92400e', lineHeight: 1.5 }}>
                🔒 Tokens will be locked 5-30min (random). Same-block or flagged wallets get up to 72h.
              </div>
              <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
                {[0.1, 0.5, 1, 5].map(v => (
                  <button key={v} onClick={() => { setAmount(String(v)); setResult(null); }}
                    style={{ flex: 1, padding: '10px 0', background: parseFloat(amount) === v ? '#111' : '#f5f5f5',
                      color: parseFloat(amount) === v ? '#fff' : '#666', border: 'none', borderRadius: 10, fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
                    {v} SOL</button>
                ))}
              </div>
              <input type="number" value={amount} onChange={e => { setAmount(e.target.value); setResult(null); }} placeholder="0.00"
                style={{ width: '100%', padding: '14px 16px', background: '#f9fafb', border: '2px solid #e5e7eb', borderRadius: 14, fontSize: 18, fontWeight: 700, color: '#111', outline: 'none', boxSizing: 'border-box', marginBottom: 12 }} />

              {result && !result.error && (
                <div style={{ background: result.isPenalty ? '#fef2f2' : '#ecfdf5', border: '1px solid ' + (result.isPenalty ? '#fecaca' : '#d1fae5'), borderRadius: 12, padding: 14, marginBottom: 12 }}>
                  <div style={{ fontSize: 13, fontWeight: 700, color: result.isPenalty ? '#dc2626' : '#059669' }}>
                    {result.isPenalty ? '⚠ PENALTY LOCK — sniper detected!' : '✓ Buy successful — tokens locked'}</div>
                  <div style={{ fontSize: 12, color: '#6b7280', marginTop: 4 }}>
                    {(result.estimatedTokens / 1e6).toFixed(1)}M tokens locked for ~{result.lockSeconds >= 3600 ? Math.floor(result.lockSeconds / 3600) + 'h' : Math.floor(result.lockSeconds / 60) + 'min'}</div>
                </div>
              )}
              {result?.error && (
                <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 12, padding: 14, marginBottom: 12, fontSize: 13, color: '#dc2626' }}>
                  {result.error}</div>
              )}

              <button onClick={handleSubmit} disabled={!parseFloat(amount) || busy || !walletConnected}
                style={{ width: '100%', padding: '16px 0', borderRadius: 14, border: 'none', fontSize: 16, fontWeight: 800, cursor: 'pointer',
                  background: walletConnected ? '#111' : '#e5e7eb', color: walletConnected ? '#fff' : '#9ca3af', opacity: busy ? 0.5 : 1 }}>
                {busy ? 'Processing...' : !walletConnected ? 'Connect Wallet' : 'Buy (tokens will be locked)'}</button>
            </div>
          )}

          {tab === 'sell' && (
            <div>
              <div style={{ fontSize: 11, color: '#9ca3af', marginBottom: 12 }}>You can only sell claimed (unlocked) tokens.</div>
              <input type="number" placeholder="Token amount" style={{ width: '100%', padding: '14px 16px', background: '#f9fafb', border: '2px solid #e5e7eb', borderRadius: 14, fontSize: 18, fontWeight: 700, color: '#111', outline: 'none', boxSizing: 'border-box', marginBottom: 12 }} />
              <button style={{ width: '100%', padding: '16px 0', borderRadius: 14, border: 'none', fontSize: 16, fontWeight: 800, cursor: 'pointer', background: '#ef4444', color: '#fff' }}>Sell</button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Launch Modal Component ─────────────────────────────
function LaunchModal({ onClose, onLaunch, walletConnected }: any) {
  const [step, setStep] = useState(0);
  const [tokenType, setTokenType] = useState('');
  const [name, setName] = useState('');
  const [ticker, setTicker] = useState('');
  const [desc, setDesc] = useState('');
  const [feeType, setFeeType] = useState('x');
  const [feeHandle, setFeeHandle] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<any>(null);
  const isCause = tokenType === 'cause';

  const types = [
    { key: 'meme', icon: '🤪', title: 'Meme', color: '#f59e0b', bg: '#fffbeb' },
    { key: 'tech', icon: '💻', title: 'Tech', color: '#6366f1', bg: '#f0f0ff' },
    { key: 'cause', icon: '💚', title: 'Cause', color: '#10b981', bg: '#ecfdf5' },
    { key: 'defi', icon: '⚡', title: 'DeFi', color: '#f97316', bg: '#fff7ed' },
  ];

  async function handleLaunch() {
    setBusy(true);
    const res = await onLaunch({ name, ticker, description: desc, uri: '', category: tokenType, feeRedirectType: isCause ? 'x' : feeType, feeRedirectHandle: feeHandle });
    setResult(res);
    setBusy(false);
  }

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 200, display: 'flex', alignItems: 'center', justifyContent: 'center' }} onClick={onClose}>
      <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.4)', backdropFilter: 'blur(6px)' }} />
      <div onClick={e => e.stopPropagation()}
        style={{ position: 'relative', width: 520, maxWidth: '92%', maxHeight: '90vh', overflowY: 'auto', background: '#fff', borderRadius: 24, boxShadow: '0 24px 80px rgba(0,0,0,0.15)' }}>
        <div style={{ padding: '24px 28px 20px', borderBottom: '1px solid #f0f0f0', display: 'flex', justifyContent: 'space-between' }}>
          <div>
            <h2 style={{ fontSize: 20, fontWeight: 800, color: '#111', margin: 0 }}>Launch a token</h2>
            <p style={{ fontSize: 13, color: '#9ca3af', margin: '4px 0 0' }}>{['Choose type', 'Details', 'Fee redirect', 'Review'][step]}</p>
          </div>
          <button onClick={onClose} style={{ background: '#f5f5f5', border: 'none', borderRadius: 10, width: 36, height: 36, cursor: 'pointer', fontSize: 16, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>✕</button>
        </div>
        <div style={{ padding: '24px 28px 28px' }}>
          {/* Step indicators */}
          <div style={{ display: 'flex', gap: 4, justifyContent: 'center', marginBottom: 24 }}>
            {[0,1,2,3].map(s => <div key={s} style={{ width: s === step ? 24 : 8, height: 8, borderRadius: 4, background: s <= step ? '#111' : '#e5e7eb' }} />)}
          </div>

          {step === 0 && (
            <div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                {types.map(tt => (
                  <div key={tt.key} onClick={() => setTokenType(tt.key)}
                    style={{ padding: 20, borderRadius: 16, cursor: 'pointer', background: tokenType === tt.key ? tt.bg : '#fafafa', border: `2px solid ${tokenType === tt.key ? tt.color : '#f0f0f0'}` }}>
                    <div style={{ fontSize: 32, marginBottom: 10 }}>{tt.icon}</div>
                    <div style={{ fontSize: 14, fontWeight: 700, color: '#111' }}>{tt.title}</div>
                  </div>
                ))}
              </div>
              <button onClick={() => { if (tokenType) setStep(1); }} disabled={!tokenType}
                style={{ width: '100%', padding: '14px 0', borderRadius: 14, border: 'none', fontSize: 15, fontWeight: 800, cursor: tokenType ? 'pointer' : 'not-allowed', marginTop: 20, background: tokenType ? '#111' : '#e5e7eb', color: tokenType ? '#fff' : '#9ca3af' }}>Continue</button>
            </div>
          )}

          {step === 1 && (
            <div>
              <input value={name} onChange={e => setName(e.target.value)} placeholder="Token name" style={{ width: '100%', padding: '12px 14px', background: '#f9fafb', border: '2px solid #e5e7eb', borderRadius: 12, fontSize: 15, color: '#111', outline: 'none', boxSizing: 'border-box', marginBottom: 12 }} />
              <input value={ticker} onChange={e => setTicker(e.target.value.toUpperCase())} placeholder="TICKER" maxLength={10} style={{ width: '100%', padding: '12px 14px', background: '#f9fafb', border: '2px solid #e5e7eb', borderRadius: 12, fontSize: 15, color: '#111', outline: 'none', boxSizing: 'border-box', marginBottom: 12 }} />
              <textarea value={desc} onChange={e => setDesc(e.target.value)} placeholder="Description" rows={3} style={{ width: '100%', padding: '12px 14px', background: '#f9fafb', border: '2px solid #e5e7eb', borderRadius: 12, fontSize: 14, color: '#111', outline: 'none', boxSizing: 'border-box', resize: 'vertical', marginBottom: 16 }} />
              <div style={{ display: 'flex', gap: 10 }}>
                <button onClick={() => setStep(0)} style={{ flex: 1, padding: '14px 0', borderRadius: 14, border: '2px solid #e5e7eb', fontSize: 15, fontWeight: 700, cursor: 'pointer', background: '#fff', color: '#666' }}>Back</button>
                <button onClick={() => { if (name && ticker) setStep(2); }} disabled={!name || !ticker}
                  style={{ flex: 2, padding: '14px 0', borderRadius: 14, border: 'none', fontSize: 15, fontWeight: 800, cursor: name && ticker ? 'pointer' : 'not-allowed', background: name && ticker ? '#111' : '#e5e7eb', color: name && ticker ? '#fff' : '#9ca3af' }}>Continue</button>
              </div>
            </div>
          )}

          {step === 2 && (
            <div>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 700, color: '#111', marginBottom: 12 }}>{isCause ? 'Link X account for charity wallet' : 'Where should creator fees go?'}</label>
              {!isCause && (
                <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
                  {[{ k: 'x', l: 'X' }, { k: 'github', l: 'GitHub' }, { k: 'instagram', l: 'IG' }].map(fo => (
                    <button key={fo.k} onClick={() => setFeeType(fo.k)}
                      style={{ flex: 1, padding: '12px', borderRadius: 12, border: `2px solid ${feeType === fo.k ? '#6366f1' : '#f0f0f0'}`, background: feeType === fo.k ? '#f0f0ff' : '#fafafa', cursor: 'pointer', fontWeight: 700, fontSize: 14, color: feeType === fo.k ? '#6366f1' : '#666' }}>{fo.l}</button>
                  ))}
                </div>
              )}
              <input value={feeHandle} onChange={e => setFeeHandle(e.target.value)} placeholder="@handle"
                style={{ width: '100%', padding: '12px 14px', background: '#f9fafb', border: '2px solid #e5e7eb', borderRadius: 12, fontSize: 15, color: '#111', outline: 'none', boxSizing: 'border-box', marginBottom: 16 }} />
              {isCause && <div style={{ background: '#ecfdf5', borderRadius: 10, padding: 12, marginBottom: 16, fontSize: 11, color: '#065f46' }}>🏦 A charity wallet will be auto-created. Only this X account can withdraw.</div>}
              <div style={{ display: 'flex', gap: 10 }}>
                <button onClick={() => setStep(1)} style={{ flex: 1, padding: '14px 0', borderRadius: 14, border: '2px solid #e5e7eb', fontSize: 15, fontWeight: 700, cursor: 'pointer', background: '#fff', color: '#666' }}>Back</button>
                <button onClick={() => setStep(3)} style={{ flex: 2, padding: '14px 0', borderRadius: 14, border: 'none', fontSize: 15, fontWeight: 800, cursor: 'pointer', background: '#111', color: '#fff' }}>Continue</button>
              </div>
            </div>
          )}

          {step === 3 && (
            <div>
              <div style={{ background: '#f9fafb', borderRadius: 14, padding: 18, marginBottom: 16 }}>
                {[{ l: 'Type', v: tokenType }, { l: 'Name', v: name }, { l: 'Ticker', v: '$' + ticker },
                  { l: 'Supply', v: '1,000,000,000' }, { l: 'Buyer Locks', v: '5-30min random' },
                  { l: 'Penalty Locks', v: '72h for snipers' }, { l: 'Max Wallet', v: '4%' },
                  { l: 'Fees', v: '1% platform + 1% creator' }, { l: 'Cost', v: '2.5 SOL' },
                ].map((r, i) => (
                  <div key={i} style={{ display: 'flex', justifyContent: 'space-between', padding: '7px 0', borderBottom: i < 8 ? '1px solid #f0f0f0' : 'none' }}>
                    <span style={{ fontSize: 12, color: '#9ca3af' }}>{r.l}</span>
                    <span style={{ fontSize: 12, fontWeight: 600, color: '#111' }}>{r.v}</span>
                  </div>
                ))}
              </div>

              {result?.error && <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 12, padding: 14, marginBottom: 12, fontSize: 13, color: '#dc2626' }}>{result.error}</div>}
              {result?.success && <div style={{ background: '#ecfdf5', border: '1px solid #d1fae5', borderRadius: 12, padding: 14, marginBottom: 12, fontSize: 13, color: '#059669' }}>✓ Token launched! Mint: {result.mint?.slice(0, 12)}...</div>}

              <div style={{ display: 'flex', gap: 10 }}>
                <button onClick={() => setStep(2)} style={{ flex: 1, padding: '14px 0', borderRadius: 14, border: '2px solid #e5e7eb', fontSize: 15, fontWeight: 700, cursor: 'pointer', background: '#fff', color: '#666' }}>Back</button>
                <button onClick={handleLaunch} disabled={busy || !walletConnected}
                  style={{ flex: 2, padding: '14px 0', borderRadius: 14, border: 'none', fontSize: 15, fontWeight: 800, cursor: 'pointer',
                    background: walletConnected ? (isCause ? 'linear-gradient(135deg,#10b981,#059669)' : '#111') : '#e5e7eb',
                    color: walletConnected ? '#fff' : '#9ca3af', opacity: busy ? 0.5 : 1 }}>
                  {busy ? 'Launching...' : !walletConnected ? 'Connect Wallet First' : isCause ? 'Launch Cause 💚' : 'Launch 🚀'}</button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
