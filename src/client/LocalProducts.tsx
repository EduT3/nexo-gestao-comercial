import { Archive, ArrowCounterClockwise, PencilSimple, Plus } from '@phosphor-icons/react';
import { money } from './local-format';
import { stockQuantity } from './stock-entry-selection';
import './catalog-reading.css';

type CatalogProduct = {
  id: string; name: string; internal_code: string; price_cents: bigint; unit: string; active: bigint;
};

export function LocalProducts<T extends CatalogProduct>({
  rows, balances, loaded, administrator, busy, onEdit, onStock, onActive,
}: {
  rows: readonly T[];
  balances: ReadonlyMap<string, bigint>;
  loaded: boolean;
  administrator: boolean;
  busy: boolean;
  onEdit(product: T): void;
  onStock(product: T): void;
  onActive(product: T): void;
}) {
  return <div className="table-scroll catalog-reading" tabIndex={0} role="region" aria-label="Lista de produtos e estoque">
    <table aria-label="Produtos e quantidades em estoque" className={administrator ? "catalog-manage" : undefined}>
      <colgroup><col className="catalog-col-name" /><col className="catalog-col-code" /><col className="catalog-col-stock" /><col className="catalog-col-price" /><col className="catalog-col-status" />{administrator && <col className="catalog-col-actions" />}</colgroup>
      <thead><tr><th scope="col">Produto</th><th scope="col">Código</th><th scope="col">Em estoque</th><th scope="col">Preço</th><th scope="col">Situação</th>{administrator && <th scope="col">Ações</th>}</tr></thead>
      <tbody>{rows.map(product => {
        const balance = balances.get(product.id);
        const empty = loaded && balance !== undefined && balance <= 0n;
        const active = product.active === 1n;
        return <tr key={product.id}>
          <td className="catalog-product-name">{product.name}</td>
          <td className="catalog-product-code">{product.internal_code}</td>
          <td className="catalog-number"><div className="catalog-stock-reading"><span>{stockQuantity(balance, product.unit)}</span>{empty && <span className="catalog-stock-label">Sem estoque</span>}</div></td>
          <td className="catalog-number">{money(product.price_cents)}</td>
          <td><span className={active ? 'catalog-status is-active' : 'catalog-status'}>{active ? 'Ativo' : 'Inativo'}</span></td>
          {administrator && <td><div className="catalog-product-actions">
            <button type="button" className="catalog-stock-action" disabled={busy || !active} onClick={() => onStock(product)}><Plus size={15} aria-hidden="true" />Adicionar estoque</button>
            <div className="catalog-secondary-actions">
              <button type="button" className="text-button" title="Editar produto" disabled={busy} onClick={() => onEdit(product)}><PencilSimple size={15} aria-hidden="true" />Editar</button>
              <button type="button" className="text-button" title={active ? 'Inativar produto' : 'Reativar produto'} disabled={busy} onClick={() => onActive(product)}>{active ? <Archive size={15} aria-hidden="true" /> : <ArrowCounterClockwise size={15} aria-hidden="true" />}{active ? 'Inativar' : 'Reativar'}</button>
            </div>
          </div></td>}
        </tr>;
      })}</tbody>
    </table>
  </div>;
}
