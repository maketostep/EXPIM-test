import React, { useState } from 'react';
import { Link, useOutletContext } from 'react-router';
import { dateLabel, money, percent } from '../format';
import { Empty, Icon, PageHead, sign, Table } from '../ui';

const categories = [['commission', 'Комиссия'], ['logistics', 'Логистика'], ['advertising', 'Реклама']];

function Metrics({ report, target }) {
  const t = report.totals;
  return <section className="kpis" aria-label="Ключевые показатели">
    <article className="kpi featured"><span>Прибыль</span><strong>{money(t.profit)}</strong><small>До налогов и общехозяйственных расходов</small></article>
    <article className="kpi"><span>Выручка</span><strong>{money(t.revenue)}</strong><small><Link to={target('/operations')}>Смотреть продажи <Icon name="arrow" /></Link></small></article>
    <article className="kpi"><span>Расходы площадок</span><strong>{money(t.expenses)}</strong><small>Комиссия, логистика и реклама</small></article>
    <article className="kpi"><span>Маржинальность</span><strong className={sign(t.margin)}>{percent(t.margin)}</strong><small>Прибыль / выручка</small></article>
    <article className="kpi"><span>В остатках</span><strong>{money(report.stock.value)}</strong><small><Link to={target('/stock')}>{report.period.to ? `На ${dateLabel(report.period.to)}` : 'По всем операциям'} <Icon name="arrow" /></Link></small></article>
  </section>;
}

function ProfitTable({ report, target }) {
  const [byProduct, setByProduct] = useState(true);
  const rows = byProduct ? report.byProduct : report.byMarketplace;
  return <section className="panel" aria-labelledby="pnl-title">
    <div className="panel-head"><div><h2 id="pnl-title">Что приносит прибыль</h2><p>Нажмите на товар или площадку, чтобы увидеть продажи</p></div>
      <div className="switcher" aria-label="Разрез отчёта"><button type="button" aria-pressed={byProduct} onClick={() => setByProduct(true)}>По товарам</button><button type="button" aria-pressed={!byProduct} onClick={() => setByProduct(false)}>По площадкам</button></div></div>
    <Table label="Показатели прибыли" columns={[[byProduct ? 'Товар' : 'Площадка'], ['Выручка', true], ['FIFO', true], ['Расходы', true], ['Прибыль', true], ['Маржа', true]]}>
      {rows.map((r) => <tr key={r.id}>
        <th scope="row"><Link className="row-name row-link" aria-label={`Продажи: ${r.name}`} to={target('/operations', { [byProduct ? 'product' : 'market']: r.id })}>
          {byProduct && <span className="product-mark" aria-hidden="true">{r.name.trim().at(-1)?.toUpperCase()}</span>}{r.name}<Icon name="arrow" />
        </Link></th>
        <td className="numeric">{money(r.revenue)}</td><td className="numeric">{money(r.cogs)}</td><td className="numeric">{money(r.expenses)}</td><td className={`numeric strong ${sign(r.profit)}`}>{money(r.profit)}</td><td className="numeric">{percent(r.margin)}</td>
      </tr>)}
      <tr className="total-row"><th scope="row">Итого</th><td className="numeric">{money(report.totals.revenue)}</td><td className="numeric">{money(report.totals.cogs)}</td><td className="numeric">{money(report.totals.expenses)}</td><td className="numeric">{money(report.totals.profit)}</td><td className="numeric">{percent(report.totals.margin)}</td></tr>
    </Table>
  </section>;
}

function ExpensePanel({ report }) {
  const t = report.totals;
  return <section className="panel costs" aria-labelledby="cost-title"><div className="panel-head"><div><h2 id="cost-title">Расходы площадок</h2><p>Без закупочной себестоимости</p></div><strong>{money(t.expenses)}</strong></div>
    <div className="cost-list">{categories.map(([key, text]) => <div key={key} className="cost-item"><div><span>{text}</span><b>{money(t[key])}</b></div><div className="track" aria-hidden="true"><div className={key} style={{ width: t.expenses ? `${100 * t[key] / t.expenses}%` : '0%' }} /></div></div>)}</div>
    <div className="cost-share"><h3>Расходы к выручке</h3>
      <Table label="Расходы к выручке по площадкам" columns={[["Площадка"], ['Расходы', true], ['Доля', true]]}>
        {report.byMarketplace.map((r) => <tr key={r.id}><th scope="row">{r.name}</th><td className="numeric">{money(r.expenses)}</td><td className="numeric strong">{percent(r.revenue ? 100 * r.expenses / r.revenue : null)}</td></tr>)}
      </Table>
    </div>
  </section>;
}

function Trends({ sales }) {
  const useMonths = new Set(sales.map((sale) => sale.date)).size > 18;
  const periods = new Map();
  for (const sale of sales) {
    const date = useMonths ? sale.date.slice(0, 7) : sale.date;
    if (!periods.has(date)) periods.set(date, { date, revenue: 0, profit: 0 });
    const row = periods.get(date);
    row.revenue += sale.revenue;
    row.profit += sale.profit;
  }
  const rows = [...periods.values()].sort((a, b) => a.date.localeCompare(b.date));
  const high = Math.max(0, ...rows.map((r) => Math.max(r.revenue, r.profit)));
  const low = Math.min(0, ...rows.map((r) => r.profit));
  const x = 70, right = 630, top = 14, bottom = 178;
  const y = (amount) => bottom - (amount - low) / (high - low || 1) * (bottom - top);
  const zero = y(0);
  const space = (right - x) / rows.length;
  const width = Math.min(34, space * 0.3);
  const short = (value) => useMonths ? `${value.slice(5)}.${value.slice(2, 4)}` : dateLabel(value).slice(0, 5);
  const ticks = [...new Set([high, 0, low])];
  return <section className="panel" aria-labelledby="trend-title"><div className="panel-head"><div><h2 id="trend-title">Выручка и прибыль</h2><p>{useMonths ? 'По месяцам продаж' : 'По датам продаж'} · в выбранном периоде</p></div>
    <div className="chart-legend"><span><i />Выручка</span><span><i />Прибыль</span></div></div>
    {!rows.length ? <Empty>За период нет продаж для построения графика.</Empty> : <>
      <div className="chart-scroll" role="region" aria-label="График продаж" tabIndex={0}><svg className="trend-chart" viewBox="0 0 640 207" role="img" aria-labelledby="trend-title" aria-describedby="trend-desc">
        <desc id="trend-desc">Столбцы выручки и прибыли; точные суммы в таблице под графиком.</desc>
        {ticks.map((v) => <g key={v}><line x1={x} x2={right} y1={y(v)} y2={y(v)} className={v === 0 ? 'chart-axis' : 'chart-grid-line'} /><text x={x - 6} y={y(v) + 4} textAnchor="end">{money(v)}</text></g>)}
        {rows.map((row, i) => <g key={row.date}>{[['revenue', 'Выручка', -width - 1], ['profit', 'Прибыль', 1]].map(([key, label, offset]) => {
          const value = row[key];
          return <rect key={key} x={x + (i + 0.5) * space + offset} y={Math.min(y(value), zero)} width={width} height={Math.abs(y(value) - zero)} rx="2" className={`chart-${value < 0 ? 'loss' : key}`}><title>{short(row.date)}: {label} {money(value)}</title></rect>;
        })}{i % Math.max(1, Math.ceil(rows.length / 9)) === 0 && <text x={x + (i + 0.5) * space} y={bottom + 19} textAnchor="middle">{short(row.date)}</text>}</g>)}
      </svg></div>
      <details className="chart-data"><summary>Данные графика</summary><Table label="Динамика продаж" columns={[[useMonths ? 'Месяц' : 'Дата'], ['Выручка', true], ['Прибыль', true]]}>
        {rows.map((r) => <tr key={r.date}><th scope="row">{useMonths ? r.date : dateLabel(r.date)}</th><td className="numeric">{money(r.revenue)}</td><td className="numeric">{money(r.profit)}</td></tr>)}
      </Table></details>
    </>}
  </section>;
}

function Breakdown({ totals }) {
  const steps = [['Выручка', totals.revenue], ['Себестоимость FIFO', -totals.cogs], ['Расходы площадок', -totals.expenses], ['Прибыль', totals.profit]];
  const max = Math.max(1, ...steps.map(([, amount]) => Math.abs(amount)));
  return <section className="panel" aria-labelledby="break-title"><div className="panel-head"><div><h2 id="break-title">Из чего складывается прибыль</h2><p>Выручка минус FIFO и расходы площадок</p></div></div>
    <div className="profit-breakdown">{steps.map(([label, amount], index) => <div key={label} className={`break-row ${index === 3 ? 'break-total' : ''}`}>
      <div><span>{label}</span><strong className={index === 3 ? sign(amount) : undefined}>{money(amount)}</strong></div>
      <div className="track" aria-hidden="true"><div className={index === 3 ? (amount < 0 ? 'chart-loss' : 'chart-profit') : index === 0 ? 'chart-revenue' : 'chart-cost'} style={{ width: `${100 * Math.abs(amount) / max}%` }} /></div>
    </div>)}</div>
  </section>;
}

export default function Overview() {
  const { report, periodForm, loading, target, addOperation, busy } = useOutletContext();
  return <>
    <PageHead title="Финансовый обзор" label="Ozon и Wildberries" description="Итоги продаж, расходы и состояние товарных остатков.">
      <button type="button" className="button primary" disabled={!report} onClick={addOperation}><Icon name="plus" />Добавить операцию</button>
    </PageHead>
    {periodForm}
    {report ? <div className="dashboard" aria-busy={busy}>
      <div className="dashboard-label"><strong>Итоги</strong><span>{busy ? 'Обновляем отчёт…' : report.period.from || report.period.to ? `${report.period.from ? dateLabel(report.period.from) : 'с начала'} — ${report.period.to ? dateLabel(report.period.to) : 'по всем датам'}` : 'Весь период'}</span></div>
      <Metrics report={report} target={target} />
      <div className="finance-grid"><Trends sales={report.sales} /><Breakdown totals={report.totals} /></div>
      <div className="finance-grid"><ProfitTable report={report} target={target} /><ExpensePanel report={report} /></div>
    </div> : loading}
  </>;
}
