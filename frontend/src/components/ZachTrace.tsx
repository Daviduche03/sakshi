import { useEffect, useState } from 'react';
import {
  api, fmtTime, short,
  type TraceRunSummary, type TxTraceReport, type WalletProfileReport,
} from '../lib/api';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

const SAMPLE_SIG = '4zzkLcEYtdvBy4w9fbZfGK4PUWbcayjrAUWo93Jc6aJBdRqdmhV9FLWEe4f9z6Fx3HiLTXHmRNCKngGAgQyx7KuP';
const txUrl = (s: string) => `https://solscan.io/tx/${s}`;
const acctUrl = (a: string) => `https://solscan.io/account/${a}`;

export default function ZachTrace({ onOpenCase }: { onOpenCase: (id: string) => void }) {
  const [sig, setSig] = useState('');
  const [wallet, setWallet] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [txReport, setTxReport] = useState<TxTraceReport | null>(null);
  const [profile, setProfile] = useState<WalletProfileReport | null>(null);
  const [saved, setSaved] = useState<TraceRunSummary[]>([]);

  const loadSaved = () => { api.traces().then((r) => setSaved(r.traces)).catch(() => {}); };
  useEffect(loadSaved, []);

  async function runTx(signature: string) {
    setBusy('Tracing transaction flow… (forward hops can take a minute on public RPC)'); setError(null);
    try {
      const r = await api.traceTransaction(signature);
      setTxReport(r.report); setProfile(null); loadSaved();
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(''); }
  }

  async function runWallet(address: string) {
    setBusy('Profiling wallet…'); setError(null);
    try {
      const r = await api.traceWallet(address);
      setProfile(r.report); setTxReport(null); loadSaved();
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(''); }
  }

  async function openSaved(id: string, kind: string) {
    setBusy('Loading saved trace…'); setError(null);
    try {
      const r = await api.traceById(id);
      if (kind === 'transaction') { setTxReport(r.report as TxTraceReport); setProfile(null); }
      else { setProfile(r.report as WalletProfileReport); setTxReport(null); }
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(''); }
  }

  return (
    <main>
      <section className="panel">
        <h2>Zach mode — follow the money from one transaction</h2>
        <p className="muted">
          Paste any Solana transaction signature. TRACE reconstructs who gained and who lost
          (balance changes), names the top extractor, then follows their next outgoing
          transactions hop by hop. Movements are observed facts — intent (hack vs legitimate
          withdrawal) is never asserted.
        </p>
        <div className="row">
          <Input value={sig} onChange={(e) => setSig(e.target.value)} placeholder="Transaction signature"
            aria-label="Transaction signature" className="flex-1"
            onKeyDown={(e) => e.key === 'Enter' && sig.trim() && runTx(sig.trim())} />
          <Button disabled={!!busy || !sig.trim()} onClick={() => runTx(sig.trim())}>Trace transaction</Button>
          <Button variant="secondary" disabled={!!busy} onClick={() => { setSig(SAMPLE_SIG); runTx(SAMPLE_SIG); }}>
            Try documented $ZACHXBT withdrawal
          </Button>
        </div>
        <p className="muted small">Sample: the 340 SOL withdrawal documented in our case research (Jan 2025). Top extractor should be the wallet that received it.</p>
      </section>

      <section className="panel">
        <h2>Actor lookup — who is this wallet linked to?</h2>
        <p className="muted">Balance, first funder, top tokens, and every wallet/case TRACE has linked to this address so far (cross-case memory grows as cases are opened).</p>
        <div className="row">
          <Input value={wallet} onChange={(e) => setWallet(e.target.value)} placeholder="Wallet address"
            aria-label="Wallet address" className="flex-1"
            onKeyDown={(e) => e.key === 'Enter' && wallet.trim() && runWallet(wallet.trim())} />
          <Button disabled={!!busy || !wallet.trim()} onClick={() => runWallet(wallet.trim())}>Profile wallet</Button>
        </div>
      </section>

      {busy && <div className="banner">{busy}</div>}
      {error && <div className="banner banner-error">{error}</div>}

      {txReport && <TxReport report={txReport} />}
      {profile && <WalletReport profile={profile} onOpenCase={onOpenCase} />}

      {saved.length > 0 && (
        <section className="panel">
          <h2>Saved traces</h2>
          <ul className="saved-list">
            {saved.map((s) => (
              <li key={s.id}>
                <button className="linklike" onClick={() => openSaved(s.id, s.kind)}>
                  [{s.kind}] {s.title ?? short(s.input)} <span className="muted">· {fmtTime(s.createdAt)}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}

function EndpointChip({ kind }: { kind: string | null | undefined }) {
  return <Badge variant="outline">{kind ?? 'unknown'}</Badge>;
}

function TxReport({ report }: { report: TxTraceReport }) {
  const s = report.summary;
  return (
    <>
      <section className="panel">
        <h2>Flow summary</h2>
        <div className="trace-stats">
          <div><span>{s.totalSolExtracted.toFixed(2)} SOL</span><small>gained by wallets in this tx</small></div>
          <div><span>{report.blockTime ? fmtTime(report.blockTime) : '—'}</span><small>block time · slot {report.slot ?? '—'}</small></div>
          <div><span>{report.summary.tokenMintsMoved.length}</span><small>token mint(s) moved</small></div>
          <div><span>{report.parsedTransfers.length}</span><small>parsed transfers exposed</small></div>
        </div>
        {s.topExtractor && (
          <p>
            Top extractor:{' '}
            <a href={acctUrl(s.topExtractor.address)} target="_blank" rel="noreferrer"><code>{short(s.topExtractor.address)}</code></a>{' '}
            <strong>+{s.topExtractor.solDelta.toFixed(2)} SOL</strong>
            {s.topSource && <> · biggest source <code>{short(s.topSource.address)}</code> ({s.topSource.solDelta.toFixed(2)} SOL)</>}
          </p>
        )}
        <p className="muted small">
          Transaction{' '}
          <a href={txUrl(report.signature)} target="_blank" rel="noreferrer"><code>{short(report.signature)}</code></a>
          {' '}· fee payer <code>{report.feePayer ? short(report.feePayer) : '—'}</code>
        </p>
        <p className="muted small">{report.method}</p>
      </section>

      <section className="panel">
        <h2>Who gained / who lost (SOL balance changes)</h2>
        <div className="flow-cols">
          <div>
            <h3>Gained</h3>
            <ul className="flow-list">
              {report.solGainers.map((g) => (
                <li key={g.address}>
                  <a href={acctUrl(g.address)} target="_blank" rel="noreferrer"><code>{short(g.address)}</code></a>{' '}
                  <strong className="ok-text">+{g.solDelta.toFixed(2)}</strong> <EndpointChip kind={g.endpoint?.kind} />
                </li>
              ))}
              {!report.solGainers.length && <li className="muted">No SOL gainers.</li>}
            </ul>
          </div>
          <div>
            <h3>Lost</h3>
            <ul className="flow-list">
              {report.solLosers.map((g) => (
                <li key={g.address}>
                  <a href={acctUrl(g.address)} target="_blank" rel="noreferrer"><code>{short(g.address)}</code></a>{' '}
                  <strong className="bad">−{Math.abs(g.solDelta).toFixed(2)}</strong> <EndpointChip kind={g.endpoint?.kind} />
                </li>
              ))}
              {!report.solLosers.length && <li className="muted">No SOL losers.</li>}
            </ul>
          </div>
        </div>
      </section>

      {!!report.tokenMovers.length && (
        <section className="panel">
          <h2>Token movements (by owner)</h2>
          <ul className="flow-list">
            {report.tokenMovers.map((m, i) => (
              <li key={i}>
                <code>{short(m.from)}</code> → <code>{short(m.to)}</code> · {m.deltaUi.toLocaleString(undefined, { maximumFractionDigits: 2 })} of{' '}
                <a href={acctUrl(m.mint)} target="_blank" rel="noreferrer"><code>{short(m.mint)}</code></a>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="panel">
        <h2>Forward hops — where the extractor sent it next</h2>
        {report.forwardHops.length === 0 ? (
          <p className="muted">No value-sending follow-up transactions found in the scanned window after this transaction.</p>
        ) : (
          <table className="table">
            <thead><tr><th>When</th><th>From</th><th>To</th><th>Amount</th><th>Tx</th></tr></thead>
            <tbody>
              {report.forwardHops.flatMap((h) => h.edges.map((e, i) => (
                <tr key={`${h.signature}-${i}`}>
                  <td className="muted">{fmtTime(h.blockTime)}</td>
                  <td><code>{short(h.fromWallet)}</code></td>
                  <td>
                    {e.to.startsWith('(') ? <span className="muted">{e.to}</span> : (
                      <a href={acctUrl(e.to)} target="_blank" rel="noreferrer"><code>{short(e.to)}</code></a>
                    )}{' '}<EndpointChip kind={e.endpoint?.kind} />
                  </td>
                  <td>{e.solAmount !== null ? `${e.solAmount.toFixed(2)} SOL` : e.tokenAmount !== null ? `${e.tokenAmount.toLocaleString(undefined, { maximumFractionDigits: 2 })} tokens` : '—'}</td>
                  <td><a href={txUrl(h.signature)} target="_blank" rel="noreferrer"><code>{short(h.signature)}</code></a></td>
                </tr>
              )))}
            </tbody>
          </table>
        )}
        {!!report.forwardErrors.length && (
          <details>
            <summary className="muted small">Forward-trace limitations ({report.forwardErrors.length})</summary>
            <ul className="muted small">{report.forwardErrors.map((e, i) => <li key={i}>{e}</li>)}</ul>
          </details>
        )}
      </section>
    </>
  );
}

function WalletReport({ profile, onOpenCase }: { profile: WalletProfileReport; onOpenCase: (id: string) => void }) {
  const d = profile.dbLinks;
  return (
    <section className="panel">
      <h2>Wallet profile</h2>
      <p>
        <a href={acctUrl(profile.address)} target="_blank" rel="noreferrer"><code>{short(profile.address)}</code></a>
        {' '}· {profile.existsOnChain ? `${profile.solBalance?.toFixed(2) ?? '—'} SOL` : 'no on-chain account found'}
      </p>
      {profile.funding && (
        <p className="muted">
          First funder:{' '}
          {profile.funding.fundedBy ? <><code>{short(profile.funding.fundedBy)}</code> · {fmtTime(profile.funding.fundedAt)} · {profile.funding.amountSol?.toFixed(2)} SOL</> : 'unknown / none found'}
          {profile.funding.truncated ? ' · history truncated (too many transactions to prove first funding)' : ''}
          {' '}({profile.funding.source})
        </p>
      )}
      {!!profile.topTokenBalances.length && (
        <>
          <h3>Top token balances</h3>
          <ul className="flow-list">
            {profile.topTokenBalances.slice(0, 6).map((t) => (
              <li key={t.mint}>
                <a href={acctUrl(t.mint)} target="_blank" rel="noreferrer"><code>{short(t.mint)}</code></a> · {t.amountUi.toLocaleString(undefined, { maximumFractionDigits: 0 })}
              </li>
            ))}
          </ul>
        </>
      )}
      <h3>Links in TRACE's memory</h3>
      <ul className="flow-list">
        <li>Funded by this wallet: <strong>{d.fundedByMe.length}</strong>{d.fundedByMe.length ? <> ({d.fundedByMe.slice(0, 5).map((a) => short(a)).join(', ')})</> : null}</li>
        <li>Share a funder (siblings): <strong>{d.siblingsViaFunder.length}</strong>{d.siblingsViaFunder.length ? <> ({d.siblingsViaFunder.slice(0, 5).map((a) => short(a)).join(', ')})</> : null}</li>
        <li>Appears in <strong>{d.cases.length}</strong> rug case(s)</li>
      </ul>
      {!!d.cases.length && (
        <ul className="flow-list">
          {d.cases.map((c) => (
            <li key={c.caseId}>
              <button className="linklike" onClick={() => onOpenCase(c.caseId)}>
                {c.symbol} — score {c.score} ({c.status.replaceAll('_', ' ')}) · roles: {c.roles.join(', ')}
              </button>
            </li>
          ))}
        </ul>
      )}
      {!!profile.recentSignatures.length && (
        <>
          <h3>Recent transactions</h3>
          <ul className="flow-list">
            {profile.recentSignatures.slice(0, 8).map((s) => (
              <li key={s.signature}>
                <a href={txUrl(s.signature)} target="_blank" rel="noreferrer"><code>{short(s.signature)}</code></a>{' '}
                <span className="muted">{fmtTime(s.blockTime)}{s.err ? ' · failed' : ''}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="muted small">Links are funding/activity observed in cases TRACE has opened — a shared funder is not proof of shared control.</p>
    </section>
  );
}
