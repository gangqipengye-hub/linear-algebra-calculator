import { useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { Button } from "./ui.jsx";

const keys = ["7", "8", "9", "Backspace", "4", "5", "6", "-", "1", "2", "3", "/", "0", ".", "e", "+"];
const captions = { Backspace: "⌫", "-": "−" };
const names = { Backspace: "退格", "-": "负号", "/": "分数线", ".": "小数点", e: "科学计数法 e", "+": "加号" };

export function MatrixKeypad({ cell, field, title, value, onKey, onMove, canGoBack, canGoForward, systemKeyboard, calculate, close }) {
  const tray = useRef(null);
  useLayoutEffect(() => {
    const input = field.current;
    if (!input) return;
    const { top, bottom } = input.getBoundingClientRect();
    const lowest = tray.current.getBoundingClientRect().top - 10;
    const highest = (document.querySelector(".topbar")?.getBoundingClientRect().bottom ?? 0) + 8;
    if (bottom > lowest) window.scrollBy(0, bottom - lowest);
    else if (top < highest) window.scrollBy(0, top - highest);
  }, [cell, field]);

  return createPortal(<section ref={tray} id="matrixKeypad" className="matrix-keypad" aria-label="矩阵数字键盘"
    onKeyDown={e => { if (e.key === "Escape") { e.preventDefault(); close(); } }}>
    <div className="keypad-head">
      <div className="keypad-cell"><span>{title}</span><strong aria-live="polite">{value || "空白"}</strong></div>
      <Button kind="text" onClick={systemKeyboard}>系统键盘</Button>
      <Button kind="soft" data-close-keypad onClick={close}>完成</Button>
    </div>
    <div className="keypad-keys" onPointerDown={e => e.preventDefault()}>
      {keys.map(key => <button type="button" className="keypad-key" key={key} aria-label={names[key] || key}
        data-operator={Object.hasOwn(names, key) || undefined} onClick={() => onKey(key)}>{captions[key] || key}</button>)}
    </div>
    <div className="keypad-move">
      <Button disabled={!canGoBack} onClick={() => onMove(-1)}>上一格</Button>
      <Button kind="soft" disabled={!canGoForward} onClick={() => onMove(1)}>下一格</Button>
      <Button kind="primary" symbol="play" onClick={calculate}>计算</Button>
    </div>
  </section>, document.body);
}
