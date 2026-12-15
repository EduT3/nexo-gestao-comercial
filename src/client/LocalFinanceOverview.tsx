import './finance-report.css';
import { isGuardReadLocked } from './LocalAccountReadError';
import {useState} from 'react';
import type {FinanceTotals} from '../shared/financial-accounts';
import {useLocalQuery} from './useLocalQuery';
import {errorMessage,money} from './local-format';
export function LocalFinanceOverview({company,active,refreshToken}:{company:string;active:boolean;refreshToken:number}) {
 const [summary,setSummary]=useState<FinanceTotals>(),[message,setMessage]=useState(''),[loading,setLoading]=useState(true);
 const requests=useLocalQuery(company,active,refreshToken,
  interactive=>{setLoading(true);setSummary(undefined);setMessage('');return window.nexoLocal!.financeTotals(company,interactive);},
  value=>{setSummary(value);setMessage('');setLoading(false);},
  error=>{setSummary(undefined);setMessage(errorMessage(error));setLoading(false);});
 return <details className="panel nexo-report" open><summary>Resumo financeiro acumulado</summary>
  {loading&&<p role="status">Consultando resumo financeiro…</p>}
  {message&&<div role="alert"><p>Não foi possível consultar o resumo financeiro. {message}</p><button type="button" className="button secondary" onClick={()=>void requests.refresh(true)}>{isGuardReadLocked(message)?'Consultar com PIN':'Tentar novamente'}</button></div>}
  {summary&&!loading&&!message&&<>
  <div className="nexo-report-head"><div><span className="nexo-report-kicker">TODO O HISTÓRICO DA EMPRESA</span><p>Não muda ao trocar a data do resumo do dia.</p></div></div>
  <dl className="nexo-report-metrics">
  <div className="nexo-report-primary"><dt>Entradas menos contas pagas</dt><dd>{money(summary.financialBalanceCents)}</dd><p>Entradas de vendas e contas recebidas: {money(summary.totalIncomeCents)}. Não é lucro nem saldo da gaveta.</p></div>
  <div><dt>Vendas após cancelamentos</dt><dd>{money(summary.netRevenueCents)}</dd><p>Bruto {money(summary.revenueCents)}{summary.reversedCents!==0n&&<> · Estornos {money(summary.reversedCents)}</>}</p></div>
  <div><dt>Contas recebidas após estornos</dt><dd>{money(summary.netReceivedCents)}</dd>{summary.reversedReceiptCents!==0n&&<p>Bruto {money(summary.receivedCents)} · Estornos {money(summary.reversedReceiptCents)}</p>}</div>
  <div><dt>Despesas pagas</dt><dd>{money(summary.paidExpenseCents)}</dd></div>
  </dl>
 </>}</details>;
}