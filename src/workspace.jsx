import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { GlassSurface, Scalar } from "app-effects";
import { LIMIT, POWER_LIMIT, operations, calculate, validateGrid, parseText, asText, basisLines } from "../dist/js/math.js";
import { Button, Icon, Modal, Select, Tag, TextArea } from "./ui.jsx";
import { Scanner } from "./scanner.jsx";
import { MatrixKeypad } from "./keypad.jsx";
import { SpectrumPanel } from "./spectrum.jsx";
import { augmentedTarget, editNumberText, operationOptions, parseClipboardMatrix, readDraft, splitAugmented } from "./workbench.mjs";

const rowsOf = (n, fn) => Array.from({ length: n }, (_, i) => fn(i));
const clone = m => m.map(row => row.slice());
const resize = (m, rows, cols) => rowsOf(rows, i => rowsOf(cols, j => m[i]?.[j] ?? "0"));
const label = name => name === augmentedTarget ? "增广矩阵 [A | b]" : name === "b" ? "向量 b" : "矩阵 " + name;
const shortcut = /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl";
const storeKey = "matrixstudio.history.v1";
const draftKey = "matrixstudio.draft.v1";
const coverKey = "matrixstudio.cover.v1";
const keypadModeKey = "matrixstudio.keypad.v1";
const covers = [
  { id: "cover", name: "白底群像" },
  { id: "sakura", name: "樱花树下" },
  { id: "festival", name: "祭典摊位" },
  { id: "hallway", name: "校园走廊" },
  { id: "dango", name: "团子大家族" },
  { id: "summer", name: "夏日合影" }
];
const coverSource = id => "./assets/clannad-" + id + ".webp?v=2";
const kotomiArt = { "--kotomi-art": `url("${coverSource("summer")}")` };

function savedCover() {
  try {
    const id = localStorage.getItem(coverKey);
    if (covers.some(cover => cover.id === id)) return id;
  } catch {}
  return "summer";
}

const groups = [
  { name: "矩阵属性", items: ["det", "rank", "cofactor"] },
  { name: "矩阵运算", items: ["inverse", "adjugate", "power", "transpose", "multiply", "add", "subtract"] },
  { name: "线性系统", items: ["rref", "solve", "cramer", "nullspace", "colspace"] },
  { name: "特征分析", items: ["eigen2"] }
];
const meta = {
  det: ["|A|", "计算方阵的行列式，并查看每一步行变换。"],
  cofactor: ["Cᵢⱼ", "选定一行一列，查看子矩阵和代数余子式。"],
  adjugate: ["adj", "计算代数余子式矩阵并转置，奇异方阵也可计算。"],
  power: ["Aᵏ", "求方阵的整数次幂。负次幂要求矩阵可逆。"],
  cramer: ["Dᵢ/D", "用替换列后的行列式求唯一解，要求 det(A) ≠ 0。"],
  rank: ["r", "将矩阵化为阶梯形，数出线性无关的行。"],
  inverse: ["A⁻¹", "通过初等行变换求方阵的逆，检查矩阵是否可逆。"],
  transpose: ["Aᵀ", "将原矩阵的行与列互换。"],
  multiply: ["×", "用行与列的点积，计算 A 与 B 的乘积。"],
  add: ["+", "将两个同型矩阵中位置相同的元素相加。"],
  subtract: ["−", "将矩阵 A 中的各个元素减去 B 中对应的元素。"],
  rref: ["R", "通过高斯–约旦消元得到行最简形。"],
  nullspace: ["ker", "求齐次方程组 Ax = 0 的基础解系和零空间维数。"],
  colspace: ["Col", "找出原矩阵中构成列空间一组基的列，并计算维数。"],
  solve: ["Ax", "输入系数矩阵 A 和常数列 b，求解线性方程组。"],
  eigen2: ["λ", "输入 2 × 2 矩阵，求特征值和特征空间，并查看对角化验算及二维变换。"]
};
const samples = [
  { title: "对称矩阵的行列式", note: "三阶方阵 · 整数", op: "det", A: [["2","1","0"],["1","3","1"],["0","1","2"]] },
  { title: "二阶矩阵的特征值与对角化", note: "实特征值 · 验算 AP = PD", op: "eigen2", A: [["2","1"],["0","1"]] },
  { title: "求齐次方程组的基础解系", note: "四个未知数 · 两个自由变量", op: "nullspace", A: [["1","2","0","-1"],["0","0","2","1"]] },
  { title: "求二阶矩阵的逆", note: "二阶方阵 · 分数结果", op: "inverse", A: [["4","1"],["2","3"]] },
  { title: "两个矩阵相乘", note: "2 × 3 与 3 × 2", op: "multiply", A: [["1","2","3"],["0","-1","2"]], B: [["2","0"],["1","3"],["4","-1"]] },
  { title: "解二元方程组", note: "两个方程 · 唯一解", op: "solve", A: [["2","1"],["1","-1"]], b: [["5"],["1"]] },
  { title: "含自由变量的方程组", note: "三个未知数 · 参数解", op: "solve", A: [["1","1","0"],["0","1","1"]], b: [["3"],["4"]] }
];
const defaults = {
  A: clone(samples[0].A),
  B: [["1","0","0"],["0","1","0"],["0","0","1"]],
  b: [["1"],["0"],["0"]]
};
const initialView = { op: "det", active: "A", matrices: defaults, result: calculate("det", defaults.A), issue: "", animated: false };
function savedView() {
  try {
    const draft = readDraft(localStorage.getItem(draftKey));
    if (draft) {
      const { op, active, matrices, calculated, options } = draft;
      const outcome = calculated ? evaluate(op, matrices, options) : { result: null, issue: "" };
      return { op, active, matrices, options, animated: false, ...outcome };
    }
  } catch {}
  return initialView;
}
function savedHistory() {
  try {
    const saved = JSON.parse(localStorage.getItem(storeKey) || "[]");
    if (Array.isArray(saved)) return saved.filter(row => row && Object.hasOwn(operations, row.op) && Array.isArray(row.A)).slice(0, 30);
  } catch {}
  return [];
}
function evaluate(op, matrices, options) {
  try { return { result: calculate(op, matrices.A, matrices[operations[op].second], options), issue: "", issueCell: null }; }
  catch (error) {
    const target = { "矩阵 A": "A", "矩阵 B": "B", "向量 b": "b" }[error.matrix];
    return { result: null, issue: error.message, issueCell: target && error.cell ? { target, ...error.cell } : null };
  }
}
function OpIcon({ op }) {
  const [glyph] = meta[op];
  return <span className="op-icon" aria-hidden="true">{glyph}</span>;
}
function OpCatalog({ current, choose, picker = false }) {
  const [query, setQuery] = useState("");
  const keyword = query.trim().normalize("NFKC").toLowerCase();
  const visible = groups.map(({name, items}) => ({
    name, items: items.filter(op => [operations[op].name, operations[op].formula, op]
      .some(value => value.normalize("NFKC").toLowerCase().includes(keyword)))
  })).filter(group => group.items.length);
  return <nav className={picker ? "operation-picker" : undefined} aria-label="运算目录">
    {picker && <input className="catalog-search" type="search" aria-label="搜索运算" placeholder="搜索运算" value={query} onChange={e => setQuery(e.target.value)} />}
    {!visible.length && <p role="status">没有匹配的运算。</p>}
    {visible.map(group => <section className="catalog-group" key={group.name}>
      <h3>{group.name}</h3>
      <div className="catalog-options">
        {group.items.map(op => <button type="button" key={op} className="op-row"
          aria-pressed={op === current} onClick={() => choose(op)}>
          <span>{operations[op].name}</span><small>{operations[op].formula}</small>
        </button>)}
      </div>
    </section>)}
  </nav>;
}
function Header({ page, show, help }) {
  return <header className="topbar">
    <div className="topbar-inner">
      <div className="brand">
        {__CLANNAD_THEME__ ? <span className="kotomi-avatar" style={kotomiArt} aria-hidden="true" /> : <Icon name="calculator" className="app-avatar" />}
        <div className="brand-copy">
          <strong><span lang="en">kotomino</span><span>线性代数计算器</span></strong>
          {__CLANNAD_THEME__ && <small>一之濑琴美 · <span lang="en">CLANNAD</span></small>}
        </div>
      </div>
      <GlassSurface className="top-tabs" width="auto" height="auto" borderRadius={23}
        backgroundOpacity={0.22} saturation={1.2} borderWidth={0.20} distortionScale={-65}
        greenOffset={3} blueOffset={5} blur={3} displace={0.8}>
        <nav className="page-tabs" aria-label="工作空间" data-page={page}>
          <button type="button" aria-current={page === "work" ? "page" : undefined} onClick={() => show("work")}><Icon name="calculator" />计算器</button>
          <button type="button" aria-current={page === "history" ? "page" : undefined} onClick={() => show("history")}><Icon name="clock" />历史</button>
        </nav>
      </GlassSurface>
      <Button kind="icon-button" className="help-button" symbol="help" onClick={help} aria-label="使用说明" title="使用说明" />
    </div>
  </header>;
}
function WorkHeading({ children }) {
  return <GlassSurface className="heading-glass" width="100%" height="auto" borderRadius={22}
    backgroundOpacity={0.36} saturation={1.14} borderWidth={0.18} distortionScale={-48}
    greenOffset={2} blueOffset={4} blur={6} displace={2}>
    <div className="work-heading">{children}</div>
  </GlassSurface>;
}
function CoverButton({ cover, className, open }) {
  return <button type="button" className={"cover-trigger " + className}
    aria-label="更换 CLANNAD 背景" aria-haspopup="dialog" onClick={open}>
    <img src={coverSource(cover)} alt="" width="320" height="180" />
    <span className="cover-action">换背景</span>
  </button>;
}
function Covers({ active, change, close }) {
  return <Modal title="CLANNAD 背景" close={close} wide>
    <div className="cover-gallery">
      {covers.map(({ id, name }) => <button type="button" key={id} className="cover-choice"
        aria-pressed={id === active} onClick={() => change(id)}>
        <img src={coverSource(id)} alt="" width="320" height="180" loading="lazy" />
        <span>{name}{id === active && <Icon name="check" />}</span>
      </button>)}
    </div>
  </Modal>;
}
function Dimensions({ matrix, locked, change, target }) {
  return <div className="dimensions">
    <Select aria-label={label(target) + "行数"} value={matrix.length} disabled={locked} onChange={e => change(+e.target.value, matrix[0].length)}>
      {rowsOf(LIMIT, i => <option key={i} value={i+1}>{i+1} 行</option>)}
    </Select><span aria-hidden="true">×</span>
    <Select aria-label={label(target) + "列数"} value={matrix[0].length} disabled={locked} onChange={e => change(matrix.length, +e.target.value)}>
      {rowsOf(LIMIT, i => <option key={i} value={i+1}>{i+1} 列</option>)}
    </Select>
  </div>;
}
function OperationOptions({ op, matrix, options, change }) {
  if (op === "power") return <div className="matrix-options">
    <label htmlFor="matrixExponent">整数指数 k</label>
    <Select id="matrixExponent" value={options.exponent} onChange={e => change({ exponent: Number(e.target.value) })}>
      {rowsOf(2 * POWER_LIMIT + 1, i => <option key={i} value={i - POWER_LIMIT}>{i - POWER_LIMIT}</option>)}
    </Select>
  </div>;
  if (op !== "cofactor") return null;
  return <div className="matrix-options">
    <span>余子式位置</span>
    <Select aria-label="余子式行号" value={options.row} onChange={e => change({ ...options, row: Number(e.target.value) })}>
      {rowsOf(matrix.length, i => <option key={i} value={i + 1}>{i + 1} 行</option>)}
    </Select>
    <Select aria-label="余子式列号" value={options.column} onChange={e => change({ ...options, column: Number(e.target.value) })}>
      {rowsOf(matrix[0].length, i => <option key={i} value={i + 1}>{i + 1} 列</option>)}
    </Select>
  </div>;
}
function MatrixEditor({ panelRef, op, target, matrix, targets, select, edit, replace, text, scan, drag, clear, calc, toast, keypadAvailable, options, changeOptions, issue, issueCell }) {
  const grid = useRef(null), activeInput = useRef(null), keypadButton = useRef(null);
  const pendingCaret = useRef(null);
  const [keypadMode, setKeypadMode] = useState(() => {
    try {
      const mode = localStorage.getItem(keypadModeKey);
      if (mode === "pad" || mode === "system") return mode === "pad";
    } catch {}
    return window.matchMedia("(pointer: coarse)").matches;
  });
  const [keypadCell, setKeypadCell] = useState(null);
  const columns = matrix[0].length;
  const cell = keypadAvailable && keypadCell && matrix[keypadCell.row]?.[keypadCell.column] !== undefined ? keypadCell : null;
  useEffect(() => { setKeypadCell(null); }, [op, target, keypadAvailable]);
  useLayoutEffect(() => {
    const pending = pendingCaret.current;
    if (pending) {
      pendingCaret.current = null;
      pending.input.setSelectionRange(pending.caret, pending.caret);
    }
  }, [matrix]);

  function rememberKeypadMode(enabled) {
    setKeypadMode(enabled);
    try { localStorage.setItem(keypadModeKey, enabled ? "pad" : "system"); } catch {}
  }

  function activateCell(input) {
    activeInput.current = input;
    setKeypadCell({ row: Number(input.dataset.row), column: Number(input.dataset.column) });
  }
  function openKeypad() {
    const last = activeInput.current;
    const input = grid.current.contains(last) ? last : grid.current.querySelector("input");
    flushSync(() => rememberKeypadMode(true));
    input.focus();
    input.select();
    activateCell(input);
  }
  function finishKeypad() {
    setKeypadCell(null);
    keypadButton.current.focus({ preventScroll: true });
  }
  function systemKeyboard() {
    const input = activeInput.current;
    const start = input.selectionStart, end = input.selectionEnd;
    flushSync(() => { rememberKeypadMode(false); setKeypadCell(null); });
    input.blur();
    input.focus();
    input.setSelectionRange(start, end);
  }
  function pressKey(key) {
    const input = activeInput.current;
    const { value, caret } = editNumberText(input.value, input.selectionStart, input.selectionEnd, key, input.maxLength);
    if (value === input.value) {
      input.setSelectionRange(caret, caret);
      return;
    }
    pendingCaret.current = { input, caret };
    edit(cell.row, cell.column, value);
  }
  function clearCell() {
    edit(cell.row, cell.column, "");
  }
  function moveCell(step) {
    const index = cell.row * columns + cell.column + step;
    const row = Math.floor(index / columns), column = index % columns;
    grid.current.querySelector(`[data-row="${row}"][data-column="${column}"]`)?.focus();
  }
  function calculateMatrix() {
    setKeypadCell(null);
    calc();
  }
  function paste(e, i, j) {
    if ([...e.clipboardData.items].some(i => i.type.startsWith("image/"))) return;
    try {
      const data = parseClipboardMatrix(e.clipboardData.getData("text/plain"));
      if (!data) return;
      e.preventDefault();
      if (data.length === 1 && data[0].length === 1) {
        edit(i, j, data[0][0]);
        return;
      }
      setKeypadCell(null);
      replace(target, data);
      toast("已导入" + label(target));
    } catch (cause) {
      e.preventDefault();
      toast(cause.message);
    }
  }
  function navigate(e, i, j) {
    if (e.key === "Escape" && cell) { e.preventDefault(); finishKeypad(); return; }
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) setKeypadCell(null);
    if (!["ArrowUp", "ArrowDown", "Enter"].includes(e.key) || e.ctrlKey || e.metaKey || e.nativeEvent.isComposing) return;
    const moveUp = e.key === "ArrowUp" || (e.key === "Enter" && e.shiftKey);
    const next = grid.current.querySelector('[data-row="' + (i + (moveUp ? -1 : 1)) + '"][data-column="' + j + '"]');
    if (next) { e.preventDefault(); next.focus(); }
  }
  return <section ref={panelRef} tabIndex={-1} className={"el-card panel input-panel" + (drag ? " is-dragging" : "")} aria-labelledby="inputHeading">
    <header className="panel-head el-card__header">
      <h2 id="inputHeading">矩阵输入</h2>
      <div className="input-actions">
        <Button kind="text" onClick={() => text(target)}>文本输入</Button>
        <Button kind="soft" symbol="scan" onClick={scan}>导入截图</Button>
      </div>
    </header>
    <div className="input-body el-card__body">
      <div className="matrix-toolbar">
        <div className="matrix-targets" aria-label="当前编辑的矩阵">
          {targets.map(name => <Button key={name} kind={target === name ? "soft" : "neutral"} aria-pressed={target === name} onClick={() => select(name)}>{label(name)}</Button>)}
          {targets.includes("b") && <Button kind="text" aria-haspopup="dialog" onClick={() => text(augmentedTarget)}>导入增广矩阵</Button>}
        </div>
        <Dimensions target={target} matrix={matrix} locked={target === "b"} change={(r,c) => replace(target, resize(matrix,r,c))} />
      </div>
      <OperationOptions op={op} matrix={matrix} options={options} change={changeOptions} />
      <div className="matrix-stage">
        <table className="matrix-editor" style={{ minWidth: 33 + 51 * matrix[0].length }} aria-label={label(target)} ref={grid}>
          <thead><tr><th className="matrix-corner" scope="col">{target}</th>
            {matrix[0].map((_, j) => <th key={j} scope="col">{j+1}</th>)}
          </tr></thead>
          <tbody>{matrix.map((row, i) => <tr key={i}><th scope="row">{i+1}</th>
            {row.map((value, j) => <td key={j}><input type="text" value={value} data-row={i} data-column={j}
              aria-label={label(target) + " 第 " + (i+1) + " 行第 " + (j+1) + " 列"}
              aria-invalid={issueCell?.target === target && issueCell.row === i && issueCell.column === j || undefined}
              aria-describedby={issueCell?.target === target && issueCell.row === i && issueCell.column === j ? "matrixInputError" : undefined}
              autoComplete="off" spellCheck={false} inputMode={keypadMode ? "none" : "text"} maxLength={40}
              data-keypad-active={cell?.row === i && cell.column === j ? "true" : undefined} onChange={e => edit(i,j,e.target.value)}
              onFocus={e => {
                activeInput.current = e.currentTarget;
                e.currentTarget.select();
                if (keypadMode) activateCell(e.currentTarget);
              }} onClick={e => { if (keypadMode && !cell) activateCell(e.currentTarget); }}
              onKeyDown={e => navigate(e,i,j)} onPaste={e => paste(e,i,j)} /></td>)}
          </tr>)}</tbody>
        </table>
      </div>
      {issueCell?.target === target && <p className="matrix-input-error" id="matrixInputError" role="alert"><Icon name="info" />{issue}</p>}
      <div className="matrix-assist">
        <p className="matrix-hint">{drag ? "松开图片即可识别" : "分数可写成 1/3。"}</p>
        <Button ref={keypadButton} kind="text" symbol="keyboard" aria-expanded={Boolean(cell)} aria-controls={cell ? "matrixKeypad" : undefined}
          onClick={cell ? finishKeypad : openKeypad}>数字键盘</Button>
      </div>
    </div>
    <footer className="panel-footer"><Button kind="primary" symbol="play" onClick={calculateMatrix}>开始计算</Button>
      <Button kind="text" symbol="eraser" onClick={() => { clear(); grid.current.querySelector("input")?.focus(); }}>清空</Button>
    </footer>
    {cell && <MatrixKeypad cell={cell} field={activeInput} title={label(target) + " · " + (cell.row + 1) + " 行 " + (cell.column + 1) + " 列"}
      value={matrix[cell.row][cell.column]} onKey={pressKey} onMove={moveCell} clearCell={clearCell} systemKeyboard={systemKeyboard} calculate={calculateMatrix} close={finishKeypad}
      canGoBack={cell.row > 0 || cell.column > 0} canGoForward={cell.row < matrix.length - 1 || cell.column < columns - 1} />}
  </section>;
}
function MatrixDisplay({ matrix }) {
  return <div className="matrix-display" style={{ gridTemplateColumns: "repeat(" + matrix[0].length + ",max-content)" }}>
    {matrix.map((row, i) => row.map((value, j) => <span key={i + "," + j}>{value}</span>))}
  </div>;
}
function Results({ panelRef, result, issue, op, matrix, copy, animated, back, reuse }) {
  const formula = result?.formula || operations[op].formula;
  let explanation = result?.detail;
  if (op === "det" && result?.kind === "scalar") {
    explanation = result.value === "0" ? "行列式为零，矩阵 A 不可逆。" : "行列式非零，矩阵 A 可逆。";
  }
  if (op === "rank" && result?.kind === "scalar") explanation = "矩阵 A 有 " + result.value + " 个线性无关的行。";
  if (result?.kind === "matrix") explanation = "结果为 " + result.matrix.length + " 行 " + result.matrix[0].length + " 列的矩阵。";
  return <section ref={panelRef} tabIndex={-1} className="el-card panel result-panel" aria-labelledby="resultHeading">
    <header className="panel-head el-card__header"><h2 id="resultHeading">计算结果</h2>
      <div className="result-actions">
        {(result || issue) && <Button kind="text" className="back-to-input" onClick={back}>返回输入</Button>}
        <Button kind="text" symbol="copy" onClick={copy} disabled={!result}>复制</Button>
      </div>
    </header>
    <div className="result-body el-card__body" aria-live="polite">
      {!result ? <div className={"result-empty " + (issue ? "invalid" : "")}><Icon name={issue ? "info" : "calculator"} />
        <strong>{issue ? "请检查矩阵" : "输入已更新"}</strong><p>{issue || "点击「开始计算」查看当前矩阵的结果。"}</p>
      </div> : <>
        <div className="result-box">
          {result.kind === "scalar" && <div className="formula-result scalar-result"><span>{formula}</span><Scalar value={result.value} animated={animated} /></div>}
          {result.kind === "matrix" && <div className="formula-result"><span>{formula} =</span><MatrixDisplay matrix={result.matrix} /></div>}
          {result.kind === "basis" && <div className="solution"><strong>{result.value}</strong>
            {basisLines(result).map(line => <div key={line}>{line}</div>)}</div>}
          {(result.kind === "message" || result.kind === "solution") && <div className="solution">
            <strong>{result.value}</strong>{result.expressions?.map(line => <div key={line}>{line}</div>)}</div>}
        </div>
        <dl className="result-facts"><div><dt>输入维度</dt><dd className="mono">{matrix.length} × {matrix[0].length}</dd></div>
          <div><dt>结果说明</dt><dd>{explanation}</dd></div></dl>
        {result.kind === "matrix" && <div className="result-reuse"><span>继续运算</span>
          <Button kind="soft" onClick={reuse}>结果填入矩阵 A</Button>
        </div>}
      </>}
    </div>
  </section>;
}
function StepMatrix({ matrix }) {
  const [open, setOpen] = useState(false);
  return <details onToggle={e => setOpen(e.currentTarget.open)}>
    <summary>查看矩阵</summary>
    {open && <MatrixDisplay matrix={matrix} />}
  </details>;
}
function Steps({ steps, expanded, toggle }) {
  if (!steps?.length) return null;
  return <section className="el-card panel steps-panel">
    <button type="button" className="steps-toggle" aria-controls="stepList" aria-expanded={expanded} onClick={toggle}>
      <span><strong>计算步骤</strong><Tag className="step-count">{steps.length} 步</Tag></span>
      <span className="steps-action">{expanded ? "收起" : "展开"}<Icon name="chevDown" /></span>
    </button>
    <ol id="stepList" hidden={!expanded}>{steps.map((step, i) => <li key={i}>
      <div><strong>{step.title}</strong><p>{step.body}</p></div>
      {step.matrix && <StepMatrix matrix={step.matrix} />}
    </li>)}</ol>
  </section>;
}
function revealPanel(panel) {
  const element = panel.current;
  if (!element) return;
  element.focus({ preventScroll: true });
  element.scrollIntoView({ block: "start" });
}
function revealInvalidCell(panel, { row, column }) {
  requestAnimationFrame(() => {
    const input = panel.current?.querySelector(`[data-row="${row}"][data-column="${column}"]`);
    input?.blur();
    input?.focus();
  });
}
function App() {
  const [view, setView] = useState(savedView);
  const [page, setPage] = useState("work");
  const [cover, setCover] = useState(savedCover);
  const [history, setHistory] = useState(savedHistory);
  const [steps, setSteps] = useState(true);
  const [dialog, setDialog] = useState(null);
  const [drag, setDrag] = useState(false);
  const [toast, setToast] = useState("");
  const timeout = useRef(null), fileControl = useRef(null), scannerKey = useRef(0);
  const inputPanel = useRef(null), resultPanel = useRef(null);
  const { op, active, matrices, options, result, issue, issueCell, animated } = view;
  const operation = operations[op];
  const targets = operation.second ? ["A", operation.second] : ["A"];
  const importTargets = operation.second === "b" ? [...targets, augmentedTarget] : targets;
  const close = () => setDialog(null);
  const openCovers = () => setDialog({ name: "covers" });
  function chooseCover(id) {
    setCover(id);
    try { localStorage.setItem(coverKey, id); } catch {}
    close();
  }
  function notify(message) {
    clearTimeout(timeout.current);
    setToast(message);
    timeout.current = setTimeout(() => setToast(""), 2600);
  }
  function showScan(file) { setDialog({ name: "scan", file, key: ++scannerKey.current }); }
  function pick() { fileControl.current.click(); }
  function choose(next, source = matrices, requestedOptions = next === op ? options : undefined) {
    const nextOptions = operationOptions(next, source.A, requestedOptions);
    const outcome = evaluate(next, source, nextOptions);
    setView({ op: next, matrices: source, options: nextOptions, active: outcome.issueCell?.target || "A", animated: false, ...outcome });
    setPage("work");
    setSteps(true);
    close();
    if (outcome.issueCell) revealInvalidCell(inputPanel, outcome.issueCell);
  }
  function replace(target, data) {
    if (target === "b" && (data.length !== matrices.A.length || data[0].length !== 1))
      throw Error("向量 b 需要 " + matrices.A.length + " 行、1 列。");
    setView(old => {
      const copy = { ...old.matrices, [target]: clone(data) };
      if (target === "A") copy.b = resize(copy.b, data.length, 1);
      return { ...old, active: target, matrices: copy, options: operationOptions(old.op, copy.A, old.options), result: null, issue: "", issueCell: null };
    });
  }
  function importMatrix(target, data) {
    if (target !== augmentedTarget) { replace(target, data); return; }
    const system = splitAugmented(data);
    setView(old => ({ ...old, active: "A", matrices: { ...old.matrices, ...system }, result: null, issue: "", issueCell: null }));
  }
  function edit(i,j,value) {
    setView(old => {
      const target = old.active;
      const data = old.matrices[target].map((row, ri) => ri === i ? row.map((n, ci) => ci === j ? value : n) : row);
      return { ...old, matrices: { ...old.matrices, [target]: data }, result: null, issue: "", issueCell: null };
    });
  }
  function save(next) {
    setHistory(next);
    try { localStorage.setItem(storeKey, JSON.stringify(next)); }
    catch { notify("浏览器存储不可用，历史仅保留到关闭页面。"); }
  }
  function compute() {
    const next = evaluate(op, matrices, options);
    setView(old => ({ ...old, ...next, active: next.issueCell?.target || old.active, animated: true }));
    if (next.issueCell) {
      revealInvalidCell(inputPanel, next.issueCell);
    } else if (window.matchMedia("(max-width: 740px)").matches) requestAnimationFrame(() => revealPanel(resultPanel));
    if (!next.result) return;
    const B = operation.second ? clone(matrices[operation.second]) : undefined;
    const A = clone(matrices.A), sig = JSON.stringify(options ? [op,A,B,options] : [op,A,B]);
    const r = next.result;
    const summary = r.kind === "matrix" ? r.matrix.length + " × " + r.matrix[0].length + " 矩阵" : r.value;
    save([{ op,A,B,options,sig,at:Date.now(),summary }, ...history.filter(item => item.sig !== sig)].slice(0,30));
  }
  async function copyResult() {
    const text = asText(op, result);
    try { await navigator.clipboard.writeText(text); notify("已复制计算结果"); }
    catch { setDialog({ name:"copy", text }); }
  }
  function reuseResult() {
    if (result?.kind !== "matrix") return;
    try { validateGrid(result.matrix); }
    catch { notify("结果中的数值超出每格输入范围，请复制结果保存。"); return; }
    replace("A", result.matrix);
    requestAnimationFrame(() => revealPanel(inputPanel));
    notify("结果已填入矩阵 A，可继续选择运算。");
  }
  function restore(row) {
    try {
      validateGrid(row.A);
      const second = operations[row.op].second;
      if (second) validateGrid(row.B);
      const data = { ...matrices, A: clone(row.A), b: resize(matrices.b,row.A.length,1) };
      if (second) data[second] = clone(row.B);
      choose(row.op, data, row.options);
    } catch { notify("这条记录的数据不完整。"); }
  }
  useEffect(() => {
    try { localStorage.setItem(draftKey, JSON.stringify({ op, active, matrices, options, calculated: Boolean(result) })); }
    catch {}
  }, [op, active, matrices, options, result]);
  useLayoutEffect(() => { window.scrollTo(0, 0); }, [page]);
  useEffect(() => {
    const back = event => {
      if (page !== "history") return;
      event.preventDefault();
      setPage("work");
    };
    window.addEventListener("kotomino:back", back);
    return () => window.removeEventListener("kotomino:back", back);
  }, [page]);
  useEffect(() => {
    function paste(e) {
      const image = [...(e.clipboardData?.items || [])].find(i => i.type.startsWith("image/"))?.getAsFile();
      if (image) { e.preventDefault(); showScan(image); }
    }
    function dragover(e) { if (e.dataTransfer?.types.includes("Files")) { e.preventDefault(); setDrag(true); } }
    function dragleave(e) { if (!e.relatedTarget) setDrag(false); }
    function drop(e) {
      if (!e.dataTransfer?.files.length) return;
      e.preventDefault();
      setDrag(false);
      const file = [...e.dataTransfer.files].find(f => f.type.startsWith("image/"));
      if (file) showScan(file);
      else notify("请选择图片文件。");
    }
    window.addEventListener("paste",paste);
    window.addEventListener("dragover",dragover);
    window.addEventListener("dragleave",dragleave);
    window.addEventListener("drop",drop);
    return () => {
      window.removeEventListener("paste",paste);
      window.removeEventListener("dragover",dragover);
      window.removeEventListener("dragleave",dragleave);
      window.removeEventListener("drop",drop);
      clearTimeout(timeout.current);
    };
  }, []);
  useEffect(() => {
    const key = e => {
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && !dialog && page === "work") {
        e.preventDefault(); compute();
      }
    };
    window.addEventListener("keydown",key);
    return () => window.removeEventListener("keydown",key);
  }, [view,dialog,page,history]);

  return <>
    <div className="app-wallpaper" data-cover={__CLANNAD_THEME__ ? cover : undefined} aria-hidden="true">
      {__CLANNAD_THEME__ && <img src={coverSource(cover)} alt="" fetchPriority="high" />}
    </div>
    <a className="skip" href="#main">跳到计算器</a>
    <Header page={page} show={setPage} help={() => setDialog({ name:"help" })} />
    <div className={"layout " + (page === "history" ? "history-layout" : "")}>
      {page === "work" && <aside className="el-card desktop-sidebar panel">
        <div className="catalog-head"><h2>运算目录</h2></div>
        <OpCatalog current={op} choose={choose} />
        {__CLANNAD_THEME__ && <CoverButton cover={cover} className="sidebar-art" open={openCovers} />}
        <div className="catalog-foot"><Icon name="shield" />截图在本机处理</div>
      </aside>}
      <main id="main" tabIndex={-1}>
      {page === "work" ? <>
        <WorkHeading><div>
          <div className="mobile-row"><Button kind="soft" symbol="sliders" onClick={() => setDialog({ name:"operations" })}>切换运算</Button></div>
          <div className="title-line"><h1>{operation.name}</h1><span className="operation-formula">{operation.formula}</span></div>
          <p>{meta[op][1]}</p>
        </div><div className="heading-actions">
          {__CLANNAD_THEME__ && <div className="kotomi-portrait" style={kotomiArt} role="img" aria-label="一之濑琴美" />}
          <div className="heading-tools">
            {__CLANNAD_THEME__ && <Button kind="soft" className="mobile-wallpaper" aria-haspopup="dialog" onClick={openCovers}>换背景</Button>}
            <Button symbol="book" className="example-button" onClick={() => setDialog({ name:"examples" })}>载入示例</Button>
          </div>
        </div></WorkHeading>
        <div className="worksheet">
          <MatrixEditor panelRef={inputPanel} op={op} keypadAvailable={!dialog} target={active} matrix={matrices[active]} targets={targets} select={name => setView(old => ({ ...old, active:name }))}
            edit={edit} replace={replace} text={target => setDialog({ name:"text", target })}
            scan={() => showScan()} drag={drag}
            issue={issue} issueCell={issueCell}
            options={options} changeOptions={next => setView(old => ({ ...old, options: next, result: null, issue: "", issueCell: null }))}
            clear={() => replace(active, matrices[active].map(row => row.map(() => "")))} calc={compute} toast={notify} />
          {result?.kind === "spectrum"
            ? <SpectrumPanel panelRef={resultPanel} data={result} copy={copyResult} back={() => revealPanel(inputPanel)} />
            : <Results panelRef={resultPanel} result={result} issue={issue} op={op} matrix={matrices.A} copy={copyResult} animated={animated} back={() => revealPanel(inputPanel)} reuse={reuseResult} />}
        </div>
        <Steps steps={result?.steps} expanded={steps} toggle={() => setSteps(!steps)} />
      </> : <History history={history} restore={restore} clear={() => setDialog({ name:"clear-history" })} back={() => setPage("work")} />}
      </main>
    </div>
    <input ref={fileControl} type="file" accept="image/*" hidden onChange={e => {
      const file = e.target.files[0]; e.target.value=""; if (file) showScan(file);
    }} />
    {dialog?.name === "scan" && <Scanner key={dialog.key} file={dialog.file} close={close} pick={pick}
      targets={importTargets} active={active} label={label} apply={(target,data) => { importMatrix(target,data); setPage("work"); close(); notify("已填入" + label(target)); }} />}
    {__CLANNAD_THEME__ && dialog?.name === "covers" && <Covers active={cover} change={chooseCover} close={close} />}
    {dialog?.name === "operations" && <Modal title="切换运算" close={close}><OpCatalog current={op} choose={choose} picker /></Modal>}
    {dialog?.name === "text" && <TextInput active={dialog.target} targets={importTargets} matrices={matrices} close={close} apply={importMatrix} />}
    {dialog?.name === "examples" && <Modal title="载入示例" close={close}><div className="rows-list">
      {samples.map(sample => <button key={sample.title} type="button" className="list-row" onClick={() => {
        const data = { ...matrices, A:clone(sample.A), b:sample.b ? clone(sample.b) : resize(matrices.b,sample.A.length,1) };
        if (sample.B) data.B = clone(sample.B);
        choose(sample.op,data); notify("已载入示例");
      }}><OpIcon op={sample.op} /><span><strong>{sample.title}</strong><small>{sample.note}</small></span><Icon name="chevRight" /></button>)}
    </div></Modal>}
    {dialog?.name === "copy" && <Modal title="复制计算结果" close={close}>
      <TextArea aria-label="可复制的计算结果" readOnly value={dialog.text} autoFocus onFocus={e => e.target.select()} />
    </Modal>}
    {dialog?.name === "clear-history" && <Modal title="清空计算历史" close={close}>
      <p>将删除此浏览器保存的 {history.length} 条计算记录。</p>
      <div className="dialog-actions"><Button onClick={close}>保留</Button><Button kind="danger" onClick={() => { save([]);close(); }}>确认清空</Button></div>
    </Modal>}
    {dialog?.name === "help" && <Help close={close} />}
    {toast && <div className="toast" role="status"><Icon name="info" />{toast}</div>}
  </>;
}
function TextInput({ active, targets, matrices, close, apply }) {
  const [target, setTarget] = useState(active);
  const [drafts, setDrafts] = useState({});
  const [error, setError] = useState("");
  const text = useRef(null);
  const augmented = target === augmentedTarget;
  const current = augmented ? matrices.A.map((row, i) => [...row, ...matrices.b[i]]) : matrices[target];
  const draft = drafts[target] ?? current.map(row => row.join("\t")).join("\n");
  useEffect(() => { text.current.focus(); text.current.select(); }, []);
  function submit(e) {
    e.preventDefault();
    try { apply(target, parseText(draft, augmented ? LIMIT + 1 : LIMIT)); close(); }
    catch (cause) { setError(cause.message); }
  }
  function handleKey(e) {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && !e.nativeEvent.isComposing) {
      e.preventDefault();
      e.currentTarget.requestSubmit();
    }
  }
  return <Modal title="文本输入" close={close} footer={<>
    {error && <p className="field-error" id="inputTextError" role="alert">{error}</p>}
    <div className="dialog-actions text-import-actions">
      <kbd>{shortcut} + Enter</kbd>
      <Button onClick={close}>取消</Button>
      <Button kind="primary" type="submit" form="matrixTextForm">填入{label(target)}</Button>
    </div>
  </>}>
    <form id="matrixTextForm" onSubmit={submit} onKeyDown={handleKey}>
      <p>用换行分行，用空格、逗号或 Tab 分列。可直接粘贴电子表格。</p>
      {targets.includes(augmentedTarget) && <div className="text-import-target">
        <label htmlFor="textTarget">填入</label>
        <Select id="textTarget" value={target} onChange={e => { setTarget(e.target.value); setError(""); }}>
          {targets.map(name => <option key={name} value={name}>{label(name)}</option>)}
        </Select>
      </div>}
      {augmented && <p className="small">可用竖线分隔 A 和 b。最后一列会填入向量 b。</p>}
      <label className="field-label" htmlFor="inputText">{label(target)}</label>
      <TextArea ref={text} id="inputText" spellCheck={false} value={draft} aria-invalid={Boolean(error)}
        aria-describedby={error ? "inputTextError" : undefined} onChange={e => {
          setDrafts({ ...drafts, [target]: e.target.value }); setError("");
        }} />
    </form>
  </Modal>;
}
function History({ history, restore, clear, back }) {
  return <>
    <WorkHeading><div><h1>计算历史</h1><p>最近 30 次计算保存在此浏览器，可重新打开查看。</p></div>
      {!!history.length && <Button symbol="trash" onClick={clear}>清空历史</Button>}</WorkHeading>
    {history.length ? <div className="el-card panel rows-list history-list">
      {history.map((item,i) => <button type="button" key={item.sig || i} className="list-row" onClick={() => restore(item)}>
        <OpIcon op={item.op} /><span><strong>{operations[item.op].name}</strong>
          <small>{new Date(item.at).toLocaleString("zh-CN",{month:"numeric",day:"numeric",hour:"2-digit",minute:"2-digit"})} · {item.A.length} × {item.A[0]?.length ?? 0}
            {item.op === "power" && item.options && " · k = " + item.options.exponent}
            {item.op === "cofactor" && item.options && " · (" + item.options.row + ", " + item.options.column + ")"}</small></span>
        <span className="history-value">{item.summary}</span><Icon name="chevRight" />
      </button>)}
    </div> : <div className="el-card panel history-empty"><Icon name="clock" /><h2>这里还没有计算记录</h2>
      <p>在工作台点击「开始计算」后，可以在这里重新打开。</p><Button onClick={back}>返回工作台</Button></div>}
  </>;
}
function Help({ close }) {
  return <Modal title="使用说明" close={close}>
    <h3>从矩阵开始</h3><p>选择运算后，逐格输入或用「文本输入」粘贴整个矩阵。矩阵最多可输入 8 行、8 列。</p>
    <h3>截图识别</h3><p>选择、拖入或粘贴截图。整道题的截图可以先框选矩阵，再核对数字。手写内容和上下排版的分数可手动输入。</p>
    <h3>线性方程组</h3><p>把系数填入 A，把等号右侧的常数填入向量 b。也可从文本或截图导入增广矩阵 [A | b]，最后一列会填入 b。</p>
    <h3>本机草稿</h3><p>刷新页面后会恢复当前运算和已输入的矩阵，计算历史单独保存。</p>
    <h3>快捷键</h3><div className="key-row"><span>粘贴截图</span><kbd>{shortcut} + V</kbd></div>
    <div className="key-row"><span>开始计算</span><kbd>{shortcut} + Enter</kbd></div>
  </Modal>;
}

createRoot(document.getElementById("root")).render(<App />);
