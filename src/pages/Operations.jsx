import React, { Fragment, useState } from 'react';
import { useOutletContext, useSearchParams } from 'react-router';
import { count, dateLabel, money, request } from '../format';
import { Confirm, Empty, Icon, PageHead, sign, Table } from '../ui';

const categories = [['commission', 'Комиссия'], ['logistics', 'Логистика'], ['advertising', 'Реклама']];

function SaleDetail({ sale }) {
  return <div className="sale-detail"><div><h3>Партии FIFO</h3><ul>{sale.allocations.map((lot) => <li key={lot.receiptId}><span>#{lot.receiptId} · {dateLabel(lot.date)}</span><span>{count(lot.qty)} × {money(lot.unitCost)} = <b>{money(lot.cost)}</b></span></li>)}</ul></div>
    <div><h3>Как посчитана прибыль</h3><dl><div><dt>Выручка · {count(sale.qty)} × {money(sale.unitPrice)}</dt><dd>{money(sale.revenue)}</dd></div><div><dt>Себестоимость FIFO</dt><dd>{money(sale.cogs)}</dd></div>
      {categories.map(([key, text]) => <div key={key}><dt>{text}</dt><dd>{money(sale[key])}</dd></div>)}
      <div className="detail-total"><dt>Прибыль · выручка − FIFO − расходы</dt><dd className={sign(sale.profit)}>{money(sale.profit)}</dd></div></dl></div></div>;
}

export default function Operations() {
  const { report, periodForm, loading, addOperation, refresh, setNotice } = useOutletContext();
  const [params, setParams] = useSearchParams();
  const [open, setOpen] = useState(null);
  const [removing, setRemoving] = useState(null);
  const mode = params.get('view') === 'receipts' ? 'receipts' : 'sales';
  const filter = params.get('product') ? { key: 'productId', id: Number(params.get('product')) }
    : params.get('market') ? { key: 'marketplaceId', id: Number(params.get('market')) } : null;
  const products = new Map(report?.products.map(({ id, name }) => [id, name]));
  const marketplaces = new Map(report?.marketplaces.map((m) => [m.id, m]));
  const filtered = filter ? report?.sales.filter((sale) => sale[filter.key] === filter.id) : report?.sales;
  const isSales = mode === 'sales';
  const rows = isSales ? filtered : report?.receipts;
  const filterName = !filter ? '' : (filter.key === 'productId' ? products.get(filter.id) : marketplaces.get(filter.id)?.name) || `#${params.get('product') ?? params.get('market')}`;
  function updateParams(update) {
    const next = new URLSearchParams(params);
    update(next);
    setParams(next);
  }
  const removeButton = (kind, row) => <button type="button" className="detail-button danger-text" aria-label={`Удалить ${kind === 'sales' ? 'продажу' : 'поступление'} №${row.id}`} onClick={() => setRemoving({ kind, row })}><Icon name="trash" /></button>;

  return <>
    <PageHead title="Журнал операций" description="Поступления, продажи и детализация FIFO."><button type="button" className="button primary" disabled={!report} onClick={addOperation}><Icon name="plus" />Добавить операцию</button></PageHead>
    {periodForm}
    {!report ? loading : <section className="panel journal-page" aria-labelledby="journal-title">
      <div className="panel-head"><div><h2 id="journal-title">Операции за период</h2><p>Откройте расчёт продажи, чтобы увидеть партии и расходы</p></div>
        <div className="switcher" aria-label="Вид операций">{[['sales', 'Продажи', filtered.length], ['receipts', 'Поступления', report.receipts.length]].map(([key, text, length]) => <button type="button" key={key} aria-pressed={mode === key} onClick={() => updateParams((next) => key === 'sales' ? next.delete('view') : next.set('view', key))}>{text} <span>{length}</span></button>)}</div></div>
      {isSales && filter && <div className="journal-filter"><p role="status"><strong>{filter.key === 'productId' ? 'Товар' : 'Площадка'}: {filterName}</strong> <span>Показано {count(filtered.length)} из {count(report.sales.length)}</span></p>
        <button type="button" className="button" aria-label="Сбросить фильтр продаж" onClick={() => updateParams((next) => { next.delete('product'); next.delete('market'); })}>Сбросить фильтр</button></div>}
      {!rows.length ? <Empty>{isSales ? (filter ? 'Нет продаж по этому фильтру за выбранный период.' : 'За период нет продаж.') : 'За период нет поступлений.'}</Empty> : isSales ?
        <Table label="Продажи за период" columns={[["Дата"], ['Товар'], ['Площадка'], ['Шт.', true], ['Выручка', true], ['FIFO', true], ['Расходы', true], ['Прибыль', true], ['Действия', true]]}>
          {rows.map((r) => { const m = marketplaces.get(r.marketplaceId); const expanded = open === r.id; return <Fragment key={r.id}>
            <tr><td>{dateLabel(r.date)}</td><th scope="row">{products.get(r.productId)}</th><td><span className={`badge ${m.code}`}>{m.name}</span></td><td className="numeric">{count(r.qty)}</td><td className="numeric">{money(r.revenue)}</td><td className="numeric">{money(r.cogs)}</td><td className="numeric">{money(r.expenses)}</td><td className={`numeric strong ${sign(r.profit)}`}>{money(r.profit)}</td><td className="numeric"><div className="row-actions"><button type="button" className="detail-button" aria-label={`Расчёт продажи №${r.id}`} aria-expanded={expanded} aria-controls={`sale-${r.id}`} onClick={() => setOpen(expanded ? null : r.id)}><Icon name="chevron" /></button>{removeButton('sales', r)}</div></td></tr>
            <tr hidden={!expanded}><td className="detail-cell" colSpan={9} id={`sale-${r.id}`}>{expanded && <SaleDetail sale={r} />}</td></tr>
          </Fragment>; })}
        </Table> : <Table label="Поступления за период" columns={[["Дата"], ['Партия'], ['Товар'], ['Шт.', true], ['Цена закупки', true], ['Стоимость партии', true], ['Действия', true]]}>
          {rows.map((r) => <tr key={r.id}><td>{dateLabel(r.date)}</td><td>#{r.id}</td><th scope="row">{products.get(r.productId)}</th><td className="numeric">{count(r.qty)}</td><td className="numeric">{money(r.unitCost)}</td><td className="numeric strong">{money(r.value)}</td><td className="numeric">{removeButton('receipts', r)}</td></tr>)}
        </Table>}
    </section>}
    {removing && <Confirm title={removing.kind === 'sales' ? 'Удалить продажу?' : 'Удалить поступление?'}
      description={`${products.get(removing.row.productId)} · ${dateLabel(removing.row.date)} · ${count(removing.row.qty)} шт. Операция перестанет учитываться в отчёте. FIFO и остатки пересчитаются.`}
      action="Удалить операцию" close={() => setRemoving(null)} confirm={async () => {
        await request(`/api/${removing.kind}/${removing.row.id}`, { method: 'DELETE' });
        setRemoving(null); setNotice('Операция удалена. Отчёт пересчитан.'); refresh();
      }} />}
  </>;
}
