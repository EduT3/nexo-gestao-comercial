import './local-cash-desk.css';
import { useGuardPending } from './Guard';
import {LocalOperationHistory} from './LocalOperationHistory';
import { errorMessage } from './local-format';
import { useLocalQuery } from './useLocalQuery';
import { useRef, useState, type FormEvent } from 'react';
export type CashSession = { id: string; can_operate: boolean; actor_name: string; closed: bigint; balance_cents: bigint; opening_cents?: bigint; created_at?: string; movementPage: number; movementPageSize: number; movementTotal: number; movements: { id: string; reason: string; amount_cents: bigint; created_at?: string }[]; closure: { expected_cents: bigint; counted_cents: bigint } | null };
function money(value: bigint) { const sign = value < 0n ? '-' : ''; const absolute = value < 0n ? -value : value; return `${sign}R$ ${absolute / 100n},${(absolute % 100n).toString().padStart(2, '0')}`; }
function cents(value: FormDataEntryValue | null) {
  const text = String(value); if (!/^\d{1,8}(?:[,.]\d{1,2})?$/.test(text)) throw new Error('Informe um valor com até duas casas decimais.');
  const [whole, fraction = ''] = text.replace(',', '.').split('.'); return Number(BigInt(whole!) * 100n + BigInt(fraction.padEnd(2, '0')));
}
const cashDate = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
function movementDate(value?: string) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? cashDate.format(date) : '—';
}
type CashAction = 'open' | 'move' | 'close';
const pendingLabels: Record<CashAction, string> = {
  open: 'Abrindo caixa…',
  move: 'Registrando movimento…',
  close: 'Fechando caixa…',
};

export function LocalCash({ company, active = true, refreshToken = 0, administrator = true, onSaved }: { company: string; active?: boolean; refreshToken?: number; administrator?: boolean; onSaved?(): void }) {
  const bridge = window.nexoLocal!; const [current, setCurrent] = useState<CashSession|null>(),[activeError,setActiveError]=useState(''),[historyRevision,setHistoryRevision]=useState(0);
  const [counted, setCounted] = useState('');
  const [historyOpen, setHistoryOpen] = useState(false);
  const [pendingAction, setPendingAction] = useState<CashAction>();
  const [message, setMessage] = useState('');
  const guardPending = useGuardPending();
  const pendingMessage = pendingAction
    ? (guardPending ? 'Aguardando autorização…' : pendingLabels[pendingAction])
    : '';
  const busy = pendingAction !== undefined;
  const [openKey, setOpenKey] = useState(() => crypto.randomUUID()); const [moveKey, setMoveKey] = useState(() => crypto.randomUUID());
  const [checkingCash, setCheckingCash] = useState(false);
  const requestedMovementPage = useRef(0);
  const [movementRevision,setMovementRevision] = useState(0);
  const requests = useLocalQuery(company, active, refreshToken + movementRevision, async () => {
    setCheckingCash(true); setActiveError(''); return bridge.activeCash(company,requestedMovementPage.current);
  }, next => {
    if (current?.id !== next?.id) {
      setCounted(''); setMoveKey(crypto.randomUUID());
      requestedMovementPage.current=0;
      if(next?.movementPage) setMovementRevision(value=>value+1);
    } else requestedMovementPage.current=next?.movementPage ?? 0;
    setCurrent(next); setCheckingCash(false);
  }, error => {
    setCurrent(undefined); setCheckingCash(false); setActiveError(errorMessage(error));
  });
  const { refresh } = requests;
  function goMovementPage(page: number) {
    if (busy || checkingCash) return;
    requestedMovementPage.current=page;
    setMovementRevision(value=>value+1);
  }
  async function submit(event: FormEvent<HTMLFormElement>, action: CashAction) {
    event.preventDefault(); if (checkingCash) return; const element = event.currentTarget; const form = new FormData(element); const task = requests.beginMutation(); if (!task) return; setPendingAction(action); setMessage('');
    try {
      if (action === 'open') { await bridge.openCash(company, openKey, { openingCents: cents(form.get('amount')) }); if (task.isCurrent()) setOpenKey(crypto.randomUUID()); }
      if (action === 'move' && current) { await bridge.moveCash(company, moveKey, { sessionId: current.id, kind: form.get('kind'), amountCents: cents(form.get('amount')), notes: form.get('notes') }); if (task.isCurrent()) setMoveKey(crypto.randomUUID()); }
      if (action === 'close' && current) await bridge.closeCash(company, current.id, { countedCents: cents(form.get('amount')), notes: form.get('notes') });
      task.finish(); if (!task.isCurrent()) return;
      element.reset(); if (action === 'close') setCounted(''); setHistoryRevision(value=>value+1);setMessage({open:'Caixa aberto. Você já pode registrar vendas.',move:'Movimento registrado no caixa.',close:'Caixa fechado. Confira a diferença no histórico.'}[action]); onSaved?.(); await refresh();
    } catch (error) { if (task.isCurrent()) setMessage(errorMessage(error)); } finally { if (task.finish()) setPendingAction(undefined); }
  }
  return <section className="panel cash-desk" aria-label="Operação do caixa">
    <div className={current ? "cash-desk-hero" : undefined}><h2>{current===undefined?'Consultando caixa…':current ? 'Caixa aberto' : 'Caixa fechado'}</h2>{activeError&&<p role="alert">{activeError} <button type="button" className="text-button" onClick={()=>void refresh()}>Tentar novamente</button></p>}{current && <p aria-label="Saldo do caixa"><strong>Saldo: {money(current.balance_cents)}</strong></p>}{current && <><p className="cash-desk-detail">Dinheiro esperado na gaveta. Pix e cartão não entram neste saldo.</p>{current.opening_cents !== undefined && <p className="cash-desk-detail">Abertura: {money(current.opening_cents)}{current.created_at ? <> · {movementDate(current.created_at)}</> : null}</p>}</>}</div>
    {current===null && <form className="cash-opening-form" aria-label="Abertura de caixa" onSubmit={event => void submit(event, 'open')}><label>Valor inicial (R$)<input name="amount" required defaultValue="0,00" inputMode="decimal" /></label><button className="button primary" disabled={busy || checkingCash}>{pendingAction === 'open' ? pendingMessage : 'Abrir caixa'}</button></form>}
    {current && <p>Responsável pelo caixa: {current.actor_name}</p>}
    {current && !current.can_operate && <p role="status">Este caixa pertence a {current.actor_name}. Somente esse operador pode movimentar ou encerrar o atendimento.</p>}
    {current && <div className="cash-desk-ledger"><h3>Movimentos em espécie</h3>{current.movements.length === 0 ? <p className="muted">Nenhum movimento registrado neste caixa.</p> : <table aria-label="Movimentos do caixa"><thead><tr><th scope="col">Movimento</th><th scope="col" className="cash-date">Data e hora</th><th scope="col" className="cash-value">Valor</th></tr></thead><tbody>{current.movements.map(row => <tr key={row.id}><td>{{ PAYMENT: 'Pagamento de conta', PAYMENT_REVERSAL: 'Estorno de pagamento', RECEIPT: 'Recebimento de conta', RECEIPT_REVERSAL: 'Estorno de recebimento', SUPPLY: 'Suprimento', WITHDRAWAL: 'Sangria', SALE: 'Venda', REVERSAL: 'Estorno' }[row.reason] || row.reason}</td><td className="cash-date">{movementDate(row.created_at)}</td><td className={`cash-value ${row.amount_cents < 0n ? 'cash-out' : row.amount_cents > 0n ? 'cash-in' : ''}`}>{row.amount_cents > 0n ? '+' : ''}{money(row.amount_cents)}</td></tr>)}</tbody></table>}
    {current.movementTotal > current.movementPageSize && <div className="cash-movement-pages" role="group" aria-label="Páginas de movimentos do caixa">
      <button type="button" className="button secondary" disabled={busy || checkingCash || current.movementPage===0} onClick={()=>goMovementPage(current.movementPage-1)}>Mais recentes</button>
      <span role="status">Página {current.movementPage+1} de {Math.ceil(current.movementTotal/current.movementPageSize)} · {current.movementTotal} movimentos</span>
      <button type="button" className="button secondary" disabled={busy || checkingCash || (current.movementPage+1)*current.movementPageSize>=current.movementTotal} onClick={()=>goMovementPage(current.movementPage+1)}>Mais antigos</button>
    </div>}</div>}
    {current?.can_operate && <div key={current.id} className="cash-desk-actions">{administrator && <details><summary>Adicionar ou retirar dinheiro</summary><form aria-label="Movimentação de caixa" onSubmit={event => void submit(event, 'move')} className="form-grid"><label>Tipo de movimento<select aria-label="Tipo de movimento" name="kind"><option value="SUPPLY">Suprimento</option><option value="WITHDRAWAL">Sangria</option></select></label><label>Valor do movimento (R$)<input name="amount" required inputMode="decimal" /></label><label>Motivo do movimento<input name="notes" required minLength={2} maxLength={1000} /></label><button className="button primary" disabled={busy || checkingCash}>{pendingAction === 'move' ? pendingMessage : 'Registrar movimento'}</button></form></details>}
    <details><summary>Encerrar atendimento e fechar caixa</summary><form aria-label="Fechamento de caixa" onSubmit={event => void submit(event, 'close')} className="form-grid"><label>Dinheiro contado (R$)<input name="amount" value={counted} onChange={event => setCounted(event.target.value)} required inputMode="decimal" /></label>
    <p>Saldo esperado: <strong>{money(current.balance_cents)}</strong></p>
    {/^\d{1,8}(?:[,.]\d{1,2})?$/.test(counted) && <p>Diferença prevista: <strong>{money(BigInt(cents(counted)) - current.balance_cents)}</strong></p>}<label>Observações do fechamento<input name="notes" maxLength={1000} /></label><button className="button secondary" disabled={busy || checkingCash}>{pendingAction === 'close' ? pendingMessage : 'Fechar caixa'}</button></form></details></div>}
    <p role="status">{pendingMessage || message}</p>
    <div className="cash-history cash-desk-history">
      <button type="button" className="button secondary" aria-expanded={historyOpen} onClick={() => setHistoryOpen(open => !open)}>
        {historyOpen ? 'Ocultar histórico de caixas' : 'Ver histórico de caixas'}
      </button>
      <div hidden={!historyOpen}>
        <LocalOperationHistory key={company} kind="cash" company={company} active={active && historyOpen} refreshToken={refreshToken+historyRevision}/>
      </div>
    </div>

  </section>;
}
