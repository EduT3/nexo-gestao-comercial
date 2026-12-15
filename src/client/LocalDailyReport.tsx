import './finance-report.css';
import { errorMessage } from './local-format';
import { useState } from 'react';
import { useLocalQuery } from './useLocalQuery';
import { LocalAccountReadError } from './LocalAccountReadError';
export type DailyReport = { period: { from:string;to:string }; saleCount:number; grossSalesCents:bigint; cancelledSalesCents:bigint; netSalesCents:bigint; receivedCents:bigint; paidCents:bigint; financialBalanceCents:bigint; byPayment:{ method:string;amountCents:bigint }[]; products:{ productId:string;name:string;quantityMilli:bigint }[] };
function money(value: bigint) { const sign=value<0n?'-':'', absolute=value<0n?-value:value; return `${sign}R$ ${absolute/100n},${(absolute%100n).toString().padStart(2,'0')}`; }
function quantity(value: bigint) { return `${value/1000n},${(value%1000n).toString().padStart(3,'0')}`; }
function localToday() { const date=new Date(); return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`; }
function bounds(day:string) { const [year,month,date]=day.split('-').map(Number); return { from:new Date(year!,month!-1,date!,0,0,0,0).toISOString(),to:new Date(year!,month!-1,date!+1,0,0,0,0).toISOString() }; }
const paymentNames:Record<string,string>={ CASH:'Dinheiro',PIX:'PIX',DEBIT:'Débito',CREDIT:'Crédito' };
export function LocalDailyReport({ company, active: visible = true, refreshToken }: { company:string; active?:boolean; refreshToken:number }) {
 const [day,setDay]=useState(localToday); const [report,setReport]=useState<DailyReport>(); const [message,setMessage]=useState('');
 const requests=useLocalQuery(company+':'+day, Boolean(company&&visible&&day), refreshToken,
  interactive=>{setReport(undefined);setMessage('');return window.nexoLocal!.dailyReport(company,bounds(day),interactive);},
  setReport,error=>setMessage(errorMessage(error)));
 return <details className="panel nexo-report" open><summary>Resumo do dia</summary><div className="nexo-report-head"><div><span className="nexo-report-kicker">PERÍODO SELECIONADO</span><p>Cancelamentos e estornos entram na data em que aconteceram.</p></div><label>Data do resumo<input aria-label="Data do resumo" type="date" value={day} onChange={event=>setDay(event.target.value)} /></label></div>{report&&<>
 <dl className="nexo-report-metrics">
 <div className="nexo-report-primary"><dt>Entradas menos saídas</dt><dd>{money(report.financialBalanceCents)}</dd><p>Resultado financeiro do dia. Não é lucro nem dinheiro em caixa.</p></div>
 <div><dt>Vendas após cancelamentos</dt><dd>{money(report.netSalesCents)}</dd><p>{report.saleCount} registradas · Bruto {money(report.grossSalesCents)}{report.cancelledSalesCents!==0n&&<> · Cancelamentos {money(report.cancelledSalesCents)}</>}</p></div>
 <div><dt>Contas recebidas</dt><dd>{money(report.receivedCents)}</dd><p>Após estornos</p></div>
 <div><dt>Contas pagas</dt><dd>{money(report.paidCents)}</dd></div>
 </dl>
 {report.saleCount===0?<p className="nexo-report-empty">Nenhuma venda registrada neste dia.</p>:<div className="nexo-report-tables"><section><h2>Vendas por pagamento</h2><table aria-label="Vendas do dia por pagamento"><thead><tr><th>Forma</th><th>Valor original</th></tr></thead><tbody>{report.byPayment.filter(row=>row.amountCents!==0n).map(row=><tr key={row.method}><td>{paymentNames[row.method]??row.method}</td><td>{money(row.amountCents)}</td></tr>)}</tbody></table></section><section><h2>Produtos vendidos</h2><table aria-label="Produtos vendidos no dia"><thead><tr><th>Produto</th><th>Quantidade original</th></tr></thead><tbody>{report.products.map(row=><tr key={row.productId}><td>{row.name}</td><td>{quantity(row.quantityMilli)}</td></tr>)}</tbody></table></section></div>}
 {report.saleCount>0&&<p className="muted">Os detalhamentos por pagamento e produto mostram as vendas originais, antes de cancelamentos.</p>}</>}
 {!report&&!message&&visible&&day&&<p role="status">Consultando resumo do dia.</p>}{message&&<LocalAccountReadError message={message} disabled={false} onRetry={()=>void requests.refresh(true)}/>}</details>;
}