import { useEffect, useRef } from "react";
import { icon } from "../dist/js/icons.js";
import "element-plus/theme-chalk/base.css";
import "element-plus/theme-chalk/el-button.css";
import "element-plus/theme-chalk/el-select.css";
import "element-plus/theme-chalk/el-input.css";
import "element-plus/theme-chalk/el-tag.css";
import "element-plus/theme-chalk/el-card.css";
import "element-plus/theme-chalk/el-alert.css";
import "element-plus/theme-chalk/el-dialog.css";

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
const buttonTypes = {
  neutral: "",
  primary: "el-button--primary",
  soft: "el-button--primary is-plain",
  text: "is-text",
  "icon-button": "is-circle icon-button",
  danger: "el-button--danger is-plain"
};

export function Button({ children, symbol, className = "", kind = "neutral", disabled = false, ...props }) {
  return <button type="button" disabled={disabled} {...props}
    className={["el-button", buttonTypes[kind], disabled && "is-disabled", className].filter(Boolean).join(" ")}>
    {symbol && <Icon name={symbol} className="el-icon" />}
    {children && <span>{children}</span>}
  </button>;
}
export function Select({ disabled = false, children, ...props }) {
  return <span className="el-select compact-select">
    <span className={"el-select__wrapper" + (disabled ? " is-disabled" : "")}>
      <select disabled={disabled} {...props}>{children}</select>
      <span className="el-select__suffix"><Icon name="chevDown" className="el-icon" /></span>
    </span>
  </span>;
}
export function TextArea(props) {
  return <div className="el-textarea"><textarea className="el-textarea__inner" {...props} /></div>;
}
export function Tag({ children, className = "", kind = "info" }) {
  return <span className={"el-tag el-tag--" + kind + " el-tag--light el-tag--small " + className}>
    <span className="el-tag__content">{children}</span>
  </span>;
}
export function Status({ children }) {
  return <div className="el-alert el-alert--info is-light ocr-status" role="status">
    <Icon name="info" className="el-alert__icon" />
    <div className="el-alert__content">{children}</div>
  </div>;
}
export function Modal({ title, close, wide, footer, children }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return <dialog ref={ref} className={wide ? "wide" : ""} aria-labelledby="dialogTitle"
    onCancel={e => { e.preventDefault(); close(); }}
    onClick={e => { if (e.target === ref.current) close(); }}>
    <div className="dialog-panel el-dialog">
      <header className="dialog-head el-dialog__header"><h2 id="dialogTitle" className="el-dialog__title">{title}</h2>
        <Button kind="icon-button" symbol="close" onClick={close} aria-label="关闭" />
      </header>
      <div className="dialog-body el-dialog__body">{children}</div>
      {footer && <footer className="dialog-footer">{footer}</footer>}
    </div>
  </dialog>;
}
