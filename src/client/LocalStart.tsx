import { useEffect, useState } from 'react';
import { ArrowRight, CashRegister, ChartBar, Clock, Cube, ShoppingCart, WarningCircle } from '@phosphor-icons/react';
import { money } from './local-format';
import type { getLocalStartSummary } from '../local/start-summary';
import './inicio-operacional.css';

export type StartSummary = Awaited<ReturnType<typeof getLocalStartSummary>>;
const methods = { CASH: 'Espécie', PIX: 'PIX', DEBIT: 'Débito', CREDIT: 'Crédito' };
const dayFormat = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
const timeFormat = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' });

type Props = {
  company: string;
  preview: boolean;
  canManage: boolean;
  multipleCompanies: boolean;
  onSale(): void;
  onCash(): void;
  onProducts(onlyZero?: boolean): void;
  onAccounts(view: 'pagar' | 'receber' | 'resumo', period?: 'due' | 'overdue'): void;
};

function Attention({ summary, onAccounts, onProducts }: Pick<Props, 'onAccounts' | 'onProducts'> & { summary: StartSummary }) {
  const groups = [
    { view: 'pagar' as const, label: 'A pagar', source: summary.payables },
    { view: 'receber' as const, label: 'A receber', source: summary.receivables },
  ];
  const rows = (['overdue', 'due'] as const).flatMap(kind => groups.flatMap(group => {
    if (group.source.state !== 'ready' || group.source.value[kind].count === 0) return [];
    return [{ ...group, kind, ...group.source.value[kind] }];
  }));
  const zero = summary.stock.state === 'ready' ? summary.stock.value : undefined;
  const missing = groups.filter(group => group.source.state !== 'ready');
  const allClear = rows.length === 0 && zero === 0 && missing.length === 0;

  return <section className="ops-attention" aria-labelledby="ops-attention-title">
    <h2 id="ops-attention-title"><WarningCircle aria-hidden="true" size={21} /> Fila de atenção</h2>
    {allClear && <p className="ops-empty">Tudo em dia</p>}
    {rows.map(row => <div className="ops-row" key={row.kind + row.view}>
      <span className={'ops-badge ' + row.kind}>{row.kind === 'overdue' ? 'Vencidas' : 'Vencem hoje'}</span>
      <span>{row.label} · {row.count} {row.count === 1 ? 'conta' : 'contas'}</span>
      <strong>{money(row.cents)}</strong>
      <button className="ops-link" onClick={() => onAccounts(row.view,row.kind)}>Abrir contas {row.label.toLowerCase()} <ArrowRight aria-hidden="true" /></button>
    </div>)}
    {zero !== undefined && zero > 0 && <div className="ops-row ops-stock">
      <span className="ops-badge"><Cube size={16} aria-hidden="true" /> Estoque</span>
      <span>{zero} {zero === 1 ? 'produto com estoque zerado' : 'produtos com estoque zerado'}</span>
      <button className="ops-link" onClick={()=>onProducts(true)}>Abrir produtos <ArrowRight aria-hidden="true" /></button>
    </div>}
    {missing.map(group => <div className="ops-row ops-stock" key={group.view}>
      <span>{group.label} · {group.source.state === 'restricted' ? 'Consulta protegida pelo NEXO Guard.' : 'Consulta indisponível.'}</span>
      <button className="ops-link" onClick={() => onAccounts(group.view)}>Abrir contas {group.label.toLowerCase()} <ArrowRight aria-hidden="true" /></button>
    </div>)}
    {summary.stock.state === 'error' && <p role="status">Estoque zerado indisponível.</p>}
  </section>;
}

export function LocalStart(props: Props) {
  const { company, preview, canManage } = props;
  const [summary, setSummary] = useState<StartSummary>();
  const [failed, setFailed] = useState(false);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (preview) return;
    let current = true;
    const read = window.nexoLocal?.startSummary;
    if (!read) { setFailed(true); return; }
    read(company).then(value => {
      if (current) setSummary(value);
    }).catch(() => {
      if (current) setFailed(true);
    });
    return () => { current = false; };
  }, [company, preview, revision]);

  const sales = summary?.sales;
  const cash = summary?.cash;
  const totals = sales?.state === 'ready' ? sales.value : [];
  const total = totals.reduce((sum, row) => sum + row.total, 0n);
  const count = totals.reduce((sum, row) => sum + row.count, 0);
  const divisor = BigInt(count);
  const average = divisor ? (total + divisor / 2n) / divisor : undefined;
  const paymentRows = Object.entries(methods).map(([method, label]) => ({
    method, label, value: totals.find(row => row.method === method)?.total ?? 0n,
  }));
  function retry() {
    setFailed(false);
    setSummary(undefined);
    setRevision(value => value + 1);
  }

  return <section className="ops-home" aria-label="Situação da loja">
    <header className="ops-heading">
      <div><p className="ops-date">{dayFormat.format(new Date())}</p><h2>Resumo da operação</h2></div>
      <button className="button primary ops-sell" onClick={props.onSale}><ShoppingCart size={19} aria-hidden="true" /> Fazer uma venda</button>
    </header>
    {props.multipleCompanies && <p className="muted">Confira a loja indicada no cabeçalho antes de registrar uma operação.</p>}
    {preview ? <p className="muted">O resumo operacional está disponível no programa Windows.</p> :
      !summary && <p role={failed ? 'alert' : 'status'}>{failed ? 'Não foi possível consultar a situação da loja.' : 'Consultando a situação da loja…'}</p>}
    <div className={'ops-strip' + (canManage ? '' : ' ops-strip-single')}>
      <section className="ops-cash" aria-labelledby="ops-cash-title">
        <h2 id="ops-cash-title"><CashRegister size={20} aria-hidden="true" /> Caixa agora</h2>
        {cash?.state === 'ready' ? <>
          <span className="ops-cash-state">{cash.value.open ? 'Caixa aberto' : 'Caixa fechado'}</span>
          {cash.value.expected !== undefined && <>
            <span className="ops-kpi">{money(cash.value.expected)}</span>
            <p>Esperado em espécie. PIX e cartão ficam fora desse saldo.</p>
            <p className="ops-opening"><Clock size={15} aria-hidden="true" /> Abertura {money(cash.value.opening!)} às {timeFormat.format(new Date(cash.value.openedAt!))}</p>
          </>}
        </> : cash?.state === 'error' && <p role="status">Caixa indisponível.</p>}
        <button className="ops-link" onClick={props.onCash}>Abrir Meu caixa <ArrowRight aria-hidden="true" /></button>
      </section>
      {canManage && <section className="ops-sales" aria-labelledby="ops-sales-title">
        <h2 id="ops-sales-title"><ChartBar size={20} aria-hidden="true" /> Vendas de hoje</h2>
        {sales?.state === 'ready' && <>
          <div className="ops-sales-top"><strong className="ops-kpi">{money(total)}</strong><span>{count} {count === 1 ? 'venda confirmada' : 'vendas confirmadas'}{average !== undefined && <> · Ticket médio <strong>{money(average)}</strong></>}</span></div>
          {total > 0n && <div className="ops-payment-bar" aria-hidden="true">{paymentRows.filter(row => row.value > 0n).map(row =>
            <span key={row.method} data-method={row.method} style={{ flexGrow: Number(row.value) }} />)}</div>}
          <dl className="ops-payment-list">{paymentRows.map(row => <div key={row.method}><dt><span data-method={row.method} aria-hidden="true" />{row.label}</dt><dd>{money(row.value)}</dd></div>)}</dl>
        </>}
        {sales?.state === 'restricted' && <><p>Consulta protegida pelo NEXO Guard.</p><button className="ops-link" onClick={() => props.onAccounts('resumo')}>Abrir relatório diário <ArrowRight aria-hidden="true" /></button></>}
        {sales?.state === 'error' && <p role="status">Vendas indisponíveis.</p>}
      </section>}
    </div>
    {canManage && summary && <Attention summary={summary} onAccounts={props.onAccounts} onProducts={props.onProducts} />}
    <div className="ops-actions">
      <button className="button secondary" onClick={()=>props.onProducts()}>Produtos e estoque</button>
      {!preview && (failed || summary) && <button className="button secondary" onClick={retry}>Atualizar situação</button>}
    </div>
  </section>;
}
