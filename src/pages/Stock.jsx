import React from 'react';
import { useOutletContext } from 'react-router';
import { count, dateLabel, money } from '../format';
import { PageHead, Table } from '../ui';

export default function Stock() {
  const { report, periodForm, loading } = useOutletContext();
  return <>
    <PageHead title="Остатки на складе" description="Общий склад Ozon и Wildberries. Стоимость каждой партии по закупочной цене." />
    {periodForm}
    {report ? <section className="panel stock-page" aria-labelledby="stock-title"><div className="panel-head"><div><h2 id="stock-title">Складской снимок</h2><p>{report.period.to ? `На конец ${dateLabel(report.period.to)}` : 'После всех операций'} · начало периода не влияет на остаток</p></div><strong>{money(report.stock.value)}</strong></div>
      <Table label="Остатки по товарам" columns={[["Товар"], ['В наличии', true], ['Стоимость', true], ['Открытые партии']]}>
        {report.stock.rows.map((r) => <tr key={r.id}><th scope="row">{r.name}</th><td className="numeric">{count(r.qty)} шт.</td><td className="numeric strong">{money(r.value)}</td><td>{r.lots.length ? <details className="lot-details"><summary>{count(r.lots.length)} · Показать партии</summary><ul>{r.lots.map((lot) => <li key={lot.id}>#{lot.id} · {dateLabel(lot.date)} · {count(lot.qty)} × {money(lot.unitCost)}</li>)}</ul></details> : <span className="muted">Нет остатка</span>}</td></tr>)}
      </Table>
    </section> : loading}
  </>;
}
