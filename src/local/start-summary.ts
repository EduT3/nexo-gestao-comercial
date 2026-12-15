import { authorizeLocalCatalog } from './catalog.js';
import { listLocalPayablesPage, listLocalReceivablesPage } from './financial-accounts.js';
import type { LocalDatabase } from './sqlite.js';

export async function getLocalStartSummary(db: LocalDatabase, actor: string, company: string, mayRead: (action: string) => boolean, now = new Date()) {
  const role = await authorizeLocalCatalog(db, actor, company, false);
  const admin = role === 'ADMIN';
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const today = [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-');
  const cash = async () => {
    const [session] = await db.query('SELECT id, actor_id, opening_cents, created_at FROM local_cash_sessions WHERE company_id=? AND closed=0', [company]);
    if (!session) return { open: false };
    if (!admin && session.actor_id !== actor) return { open: true };
    const [movement] = await db.query('SELECT nexo_sum_cents(amount_cents) AS total FROM local_cash_movements WHERE company_id=? AND session_id=?', [company, String(session.id)]);
    return { open: true, opening: BigInt(String(session.opening_cents)), openedAt: String(session.created_at), expected: BigInt(String(session.opening_cents)) + BigInt(String(movement?.total ?? 0)) };
  };
  const sales = async () => {
    const rows = await db.query(`
      SELECT p.method, count(*) AS quantity, nexo_sum_cents(p.amount_cents) AS total
      FROM local_sales s JOIN local_sale_payments p ON p.company_id=s.company_id AND p.sale_id=s.id
      WHERE s.company_id=? AND s.created_at>=? AND s.created_at<?
        AND NOT EXISTS (SELECT 1 FROM local_sale_cancellations c WHERE c.company_id=s.company_id AND c.sale_id=s.id)
      GROUP BY p.method`, [company, start.toISOString(), end.toISOString()]);
    return rows.map(row => ({ method: String(row.method), count: Number(row.quantity), total: BigInt(String(row.total)) }));
  };
  const stock = async () => {
    const [row] = await db.query(`
      SELECT count(*) AS total FROM (
        SELECT p.id FROM local_products p LEFT JOIN local_stock_movements m
          ON m.company_id=p.company_id AND m.product_id=p.id
        WHERE p.company_id=? AND p.active=1
        GROUP BY p.id HAVING COALESCE(SUM(m.quantity_milli), 0)=0
      )`, [company]);
    return Number(row?.total ?? 0);
  };
  async function accounts(read: typeof listLocalPayablesPage | typeof listLocalReceivablesPage) {
    const due = await read(db, actor, company, { pageSize: 1, from: today, until: today });
    const overdue = await read(db, actor, company, { pageSize: 1, overdue: true, today });
    return { due: { count: due.total, cents: due.totalCents }, overdue: { count: overdue.total, cents: overdue.totalCents } };
  }
  async function metric<T>(enabled: boolean, read: () => Promise<T>) {
    if (!enabled) return { state: 'restricted' } as const;
    try { return { state: 'ready', value: await read() } as const; }
    catch { return { state: 'error' } as const; }
  }
  return {
    cash: await metric(true, cash),
    sales: await metric(admin && mayRead('daily-report'), sales),
    stock: await metric(admin, stock),
    payables: await metric(admin && mayRead('payables-page'), () => accounts(listLocalPayablesPage)),
    receivables: await metric(admin && mayRead('receivables-page'), () => accounts(listLocalReceivablesPage)),
  };
}
