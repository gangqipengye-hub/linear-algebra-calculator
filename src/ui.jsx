import { useEffect, useRef } from "react";
import { icon } from "../dist/js/icons.js";

const added = {
  calculator: '<rect x="4.5" y="3" width="15" height="18" rx="3"/><path d="M8 8h8M8 12h1m6 0h1m-8 4h1m6 0h1"/>',
  sliders: '<path d="M3 6h18M3 12h18M3 18h18"/><circle cx="8" cy="6" r="2.2" fill="white"/><circle cx="16" cy="12" r="2.2" fill="white"/><circle cx="9" cy="18" r="2.2" fill="white"/>',
  activity: '<path d="M3 12h4l2.5-7 4 14L16 12h5"/>',
  fraction: '<path d="M6 18 18 6M7 6h.02M17 18h.02" stroke-width="2.5"/>',
  frame: '<path d="M7 3H4v18h3m10-18h3v18h-3"/><path d="M9 8h.01m6 0h.01M9 12h.01m6 0h.01M9 16h.01m6 0h.01" stroke-width="2.5"/>'
};
export function Icon({ name, className = "" }) {
  const custom = added[name];
  const html = custom
    ? '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">' + custom + '</svg>'
    : icon(name);
  return <span className={"icon " + className} aria-hidden="true" dangerouslySetInnerHTML={{ __html: html }} />;
}
export function Button({ children, symbol, className = "", kind = "neutral", ...props }) {
  return <button type="button" className={"button " + kind + " " + className} {...props}>
    {symbol && <Icon name={symbol} />}{children}
  </button>;
}
export function Modal({ title, close, wide, children }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return <dialog ref={ref} className={wide ? "wide" : ""} aria-labelledby="dialogTitle"
    onCancel={e => { e.preventDefault(); close(); }}
    onClick={e => { if (e.target === ref.current) close(); }}>
    <div className="dialog-panel">
      <header className="dialog-head"><h2 id="dialogTitle">{title}</h2>
        <Button kind="icon-button" symbol="close" onClick={close} aria-label="关闭" />
      </header>
      <div className="dialog-body">{children}</div>
    </div>
  </dialog>;
}
