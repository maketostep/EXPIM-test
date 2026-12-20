import React, { useEffect, useRef, useState } from 'react';

export function Icon({ name }) {
  const icons = {
    mark: <><path d="M4 5h16M4 12h11M4 19h16"/><path d="m15 12 4-4m-4 4 4 4"/></>,
    grid: <><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></>,
    list: <path d="M8 6h13M8 12h13M8 18h13M3 6h1m-1 6h1m-1 6h1"/>,
    stock: <path d="m3 7 9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4m-9 4v10m-5-16 9 4"/>,
    tag: <><path d="M4 4h8l8 8-8 8-8-8z"/><circle cx="8.5" cy="8.5" r="1"/></>,
    plus: <path d="M12 5v14M5 12h14"/>,
    calendar: <><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/></>,
    arrow: <path d="M5 12h13m-5-5 5 5-5 5"/>,
    chevron: <path d="m6 9 6 6 6-6"/>,
    menu: <path d="M4 6h16M4 12h16M4 18h16"/>,
    close: <path d="m6 6 12 12M18 6 6 18"/>,
    trash: <path d="M5 7h14m-12 0 1 13h8l1-13M9 7V4h6v3m-5 4v5m4-5v5"/>,
  };
  return <svg className="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{icons[name]}</svg>;
}

export const sign = (value) => value < 0 ? 'negative' : value > 0 ? 'positive' : '';

export function Table({ columns, label, children }) {
  return <div className="table-wrap" role="region" aria-label={label} tabIndex={0}><table><thead><tr>{columns.map(([text, numeric]) => <th key={text} scope="col" className={numeric ? 'numeric' : ''}>{text}</th>)}</tr></thead><tbody>{children}</tbody></table></div>;
}

export function Empty({ children }) { return <p className="empty">{children}</p>; }

export function PageHead({ title, description, label = 'Управленческий учёт', children, titleRef }) {
  return <header className="page-head"><div><span className="overline">{label}</span><h1 ref={titleRef} tabIndex={-1}>{title}</h1><p>{description}</p></div>{children}</header>;
}

export function Dialog({ title, close, pending, children, label = 'EXPIM' }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => { if (dialog.open) dialog.close(); };
  }, []);
  return <dialog className="dialog" ref={ref} aria-labelledby="dialog-title" onCancel={(event) => { event.preventDefault(); if (!pending) close(); }}>
    <div className="dialog-head"><div><span className="overline">{label}</span><h2 id="dialog-title">{title}</h2></div>
      <button type="button" className="icon-button" aria-label="Закрыть" disabled={pending} onClick={close}>×</button></div>
    {children}
  </dialog>;
}

export function Confirm({ title, description, action, confirm, close }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  return <Dialog title={title} close={close} pending={pending} label="Подтверждение">
    <p>{description}</p>
    {error && <p className="notice error" role="alert">{error}</p>}
    <div className="dialog-foot"><button type="button" className="button" autoFocus disabled={pending} onClick={close}>Отмена</button>
      <button type="button" className="button danger" disabled={pending} onClick={async () => {
        setPending(true); setError('');
        try { await confirm(); } catch (failure) { setError(failure.message); }
        finally { setPending(false); }
      }}>{pending ? 'Сохраняем…' : action}</button></div>
  </Dialog>;
}
