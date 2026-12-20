import React, { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, Route, Routes, useLocation, useSearchParams } from 'react-router';
import OperationForm from './OperationForm';
import Overview from './pages/Overview';
import Operations from './pages/Operations';
import Stock from './pages/Stock';
import Products from './pages/Products';
import { request } from './format';
import { Empty, Icon, PageHead } from './ui';

const sections = [['/', 'grid', 'Обзор'], ['/operations', 'list', 'Операции'], ['/stock', 'stock', 'Остатки'], ['/products', 'tag', 'Товары']];
const projectCredit = 'Тестовое задание martunmkrtchyan.ru';

function PeriodForm({ filters, apply }) {
  const [draft, setDraft] = useState(filters);
  const [error, setError] = useState('');
  const { from, to } = filters;
  useEffect(() => { setDraft({ from, to }); setError(''); }, [from, to]);
  return <>
    <form className="filters" onSubmit={(event) => {
      event.preventDefault();
      if (draft.from && draft.to && draft.to < draft.from) return setError('Начальная дата позже конечной.');
      setError(''); apply(draft);
    }}><span className="filter-title"><Icon name="calendar" />Период отчёта</span>
      <label>С даты<input type="date" value={draft.from} onChange={(event) => {
        const value = event.target.value;
        setDraft((old) => ({ from: value, to: value && old.to < value ? '' : old.to }));
        setError('');
      }} /></label>
      <label>По дату<input type="date" min={draft.from || undefined} value={draft.to} onChange={(event) => setDraft({ ...draft, to: event.target.value })} /></label>
      <button type="submit" className="button">Применить</button><button type="button" className="button text-button" onClick={() => {
        const empty = { from: '', to: '' };
        setDraft(empty); setError(''); apply(empty);
      }}>Весь период</button>
    </form>
    {error && <p className="notice error" role="alert">{error}</p>}
  </>;
}

function Layout() {
  const { pathname } = useLocation();
  const [params, setParams] = useSearchParams();
  const from = params.get('from') ?? '';
  const to = params.get('to') ?? '';
  const [report, setReport] = useState(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [revision, setRevision] = useState(0);
  const [adding, setAdding] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButton = useRef(null);
  const activePage = sections.find(([href]) => href === pathname)?.[2] ?? 'Страница не найдена';
  const needsReport = ['/', '/operations', '/stock'].includes(pathname);
  const refresh = () => setRevision((value) => value + 1);

  function target(path, extra = {}) {
    const search = new URLSearchParams(Object.entries({ from, to, ...extra }).filter(([, value]) => value !== ''));
    return { pathname: path, search: search.size ? `?${search}` : '' };
  }
  function apply(filters) {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(filters)) {
      if (value) next.set(key, value); else next.delete(key);
    }
    setNotice('');
    setParams(next);
  }

  useEffect(() => {
    document.title = `${activePage} · EXPIM`;
    window.scrollTo(0, 0);
    document.querySelector('main h1')?.focus({ preventScroll: true });
    setMenuOpen(false);
    setNotice('');
  }, [pathname, activePage]);

  useEffect(() => {
    if (!needsReport) return;
    const abort = new AbortController();
    const query = new URLSearchParams(Object.entries({ from, to }).filter(([, value]) => value));
    setBusy(true); setError('');
    request(`/api/report?${query}`, { signal: abort.signal })
      .then((data) => { if (!abort.signal.aborted) setReport(data); })
      .catch((failure) => { if (!abort.signal.aborted) setError(failure.message); })
      .finally(() => { if (!abort.signal.aborted) setBusy(false); });
    return () => abort.abort();
  }, [needsReport, from, to, revision]);

  const newest = report ? [...report.sales, ...report.receipts].map((r) => r.date).sort().at(-1) : null;
  const routes = {
    report, target, busy, revision, refresh, setNotice, addOperation: () => setAdding(true),
    loading: busy ? <Empty>Загружаем отчёт…</Empty> : null,
    periodForm: <PeriodForm filters={{ from, to }} apply={apply} />,
  };

  return <div className="shell"><aside className="sidebar" onKeyDown={(event) => {
    if (event.key === 'Escape' && menuOpen) {
      setMenuOpen(false);
      menuButton.current?.focus();
    }
  }}>
    <Link className="brand" to={target('/')} onClick={() => setMenuOpen(false)}><span className="brand-mark"><Icon name="mark" /></span><span><b>EXPIM</b><small>Внутренний учёт</small></span></Link>
    <button className="button menu-toggle" type="button" ref={menuButton} aria-controls="main-nav" aria-expanded={menuOpen}
      aria-label={menuOpen ? 'Закрыть меню' : 'Открыть меню'} onClick={() => setMenuOpen((open) => !open)}>
      <Icon name={menuOpen ? 'close' : 'menu'} />Меню
    </button>
    <nav id="main-nav" aria-label="Разделы" data-open={menuOpen}><span className="overline">Управление</span>
      {sections.map(([path, icon, title]) => <NavLink key={path} to={target(path)} end onClick={() => setMenuOpen(false)}><Icon name={icon} />{title}</NavLink>)}
    </nav>
    <span className="sidebar-credit">{projectCredit}</span>
  </aside><main>
    <div className="topline"><span>Управление <b>/</b> <strong>{activePage}</strong></span><span className="top-status"><i /> Демо-данные</span></div>
    {needsReport && error && <div className="notice error" role="alert">{error} <button type="button" className="button" onClick={refresh}>Повторить</button></div>}
    {notice && <p className="notice" role="status">{notice}</p>}
    <Outlet context={routes} />
    <footer className="site-foot"><span className="footer-title">EXPIM · Управленческий учёт</span><span className="footer-credit">{projectCredit}</span><span>RUB · Оценка запасов FIFO</span></footer>
    {adding && report && <OperationForm products={report.products.filter((p) => !p.archived)} marketplaces={report.marketplaces}
      initialDate={to || newest || new Date().toISOString().slice(0, 10)} close={() => setAdding(false)} saved={(kind, iso) => {
        setAdding(false);
        const matches = (!from || iso >= from) && (!to || iso <= to);
        setNotice(`${kind === 'sale' ? 'Продажа сохранена.' : 'Поступление сохранено.'}${matches ? '' : ' Дата операции вне выбранного периода.'}`);
        refresh();
      }} />}
  </main></div>;
}

function NotFound() {
  return <PageHead title="Страница не найдена" description="Выберите раздел в боковом меню." />;
}

export default function App() {
  return <Routes><Route element={<Layout />}>
    <Route index element={<Overview />} />
    <Route path="operations" element={<Operations />} />
    <Route path="stock" element={<Stock />} />
    <Route path="products" element={<Products />} />
    <Route path="*" element={<NotFound />} />
  </Route></Routes>;
}
