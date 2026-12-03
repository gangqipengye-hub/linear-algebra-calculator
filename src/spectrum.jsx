import { createContext, useContext, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { spectrumAreaAt } from "../dist/js/math.js";
import { Button, Icon } from "./ui.jsx";

const matrixTex = rows => "\\begin{pmatrix}" + rows.map(row => row.map(entry => entry.tex).join("&")).join("\\\\") + "\\end{pmatrix}";
const vectorTex = entries => matrixTex(entries.map(entry => [entry]));
const matrixText = rows => "[" + rows.map(row => "[" + row.map(entry => entry.text).join(", ") + "]").join(", ") + "]";
const basisText = vectors => "{" + vectors.map(vector => "(" + vector.map(entry => entry.text).join(", ") + ")ᵀ").join(", ") + "}";
const names = [["result", "结果", "result"], ["steps", "推导", "layers"], ["diagram", "图解", "grid"]];
const colors = ["#6950bf", "#007b78"];
const mobileQuery = window.matchMedia("(max-width: 740px)");
function subscribeToMobile(onChange) {
  mobileQuery.addEventListener("change", onChange);
  return () => mobileQuery.removeEventListener("change", onChange);
}
const isMobile = () => mobileQuery.matches;
const FormulaRenderer = createContext(null);
const mathListeners = new Set();
let mathState = { status: "idle", renderer: null };
let mathAttempts = 0;

function subscribeToMath(onChange) {
  mathListeners.add(onChange);
  return () => mathListeners.delete(onChange);
}

const getMathState = () => mathState;

function setMathState(status, renderer = null) {
  mathState = { status, renderer };
  mathListeners.forEach(onChange => onChange());
}

async function loadMath() {
  if (mathState.status !== "idle" && mathState.status !== "failed") return;
  const attempt = mathAttempts++;
  setMathState("loading");
  const stylesheet = document.createElement("link");
  const css = new URL("./spectrum-math.css", import.meta.url);
  const script = new URL("./spectrum-math.js", import.meta.url);
  // A failed import can be cached by the browser. A fresh URL retries the same bundled asset.
  if (attempt) {
    script.searchParams.set("retry", attempt);
    css.searchParams.set("retry", attempt);
  }
  stylesheet.rel = "stylesheet";
  stylesheet.href = css.href;
  const cssReady = new Promise((resolve, reject) => {
    stylesheet.onload = resolve;
    stylesheet.onerror = reject;
  });
  document.head.append(stylesheet);
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(reject, 10000);
  });
  try {
    const [renderer] = await Promise.race([Promise.all([import(script.href), cssReady]), timeout]);
    if (typeof renderer.renderToString !== "function") throw new Error("Invalid formula renderer");
    setMathState("ready", renderer);
  } catch {
    stylesheet.remove();
    setMathState("failed");
  } finally {
    clearTimeout(timer);
    stylesheet.onload = stylesheet.onerror = null;
  }
}

function Formula({ tex, plain }) {
  const renderer = useContext(FormulaRenderer);
  const html = useMemo(() => renderer?.renderToString(tex, { throwOnError: false, trust: false }), [renderer, tex]);
  if (!html) return <div className="spectrum-formula spectrum-formula-text">{plain}</div>;
  return <div className="spectrum-formula" dangerouslySetInnerHTML={{ __html: html }} />;
}

function EigenCard({ root, index }) {
  return <article className="eigen-card" style={{ "--eigen-color": colors[index] }}>
    <h3>{root.multiplicity === 2 ? "二重特征值" : "特征值 " + (index + 1)}</h3>
    <div className="eigen-value"><Formula tex={"\\lambda = " + root.value.tex} plain={"λ = " + root.value.text} /></div>
    <div className="eigen-basis">
      <p>特征空间基<span>维数 {root.vectors.length}</span></p>
      <Formula tex={"\\left\\{" + root.vectors.map(vectorTex).join(",\\;") + "\\right\\}"} plain={basisText(root.vectors)} />
    </div>
  </article>;
}

function SpectrumResult({ data }) {
  const check = data.diagonalization;
  return <>
    <div className="spectrum-summary">
      <h3>{data.value}</h3>
      <p>{data.detail}</p>
      <dl className="spectrum-stats">
        <div><dt>迹</dt><dd>{data.trace.text}</dd></div>
        <div><dt>行列式</dt><dd>{data.determinant.text}</dd></div>
      </dl>
    </div>
    <div className="spectrum-eigen-grid">{data.roots.map((root, i) => <EigenCard key={i} root={root} index={i} />)}</div>
    {check && <div className="spectrum-factor">
      <div className="spectrum-factor-title"><h3>对角化矩阵</h3>{check.verified && <span><Icon name="check" />AP = PD</span>}</div>
      <div className="spectrum-matrix-pair">
        <Formula tex={"P = " + matrixTex(check.P)} plain={"P = " + matrixText(check.P)} />
        <Formula tex={"D = " + matrixTex(check.D)} plain={"D = " + matrixText(check.D)} />
      </div>
    </div>}
  </>;
}

function SpectrumSteps({ data }) {
  const check = data.diagonalization;
  return <ol className="spectrum-steps" role="list">
    <li><h3>写出特征多项式</h3>
      <Formula tex={"p(\\lambda)=\\det(\\lambda I-A)=" + data.polynomial.tex}
        plain={"p(λ) = det(λI − A) = " + data.polynomial.text} />
      <Formula tex={"\\operatorname{tr}(A)=" + data.trace.tex + ",\\quad \\det(A)=" + data.determinant.tex}
        plain={"tr(A) = " + data.trace.text + ", det(A) = " + data.determinant.text} />
    </li>
    <li><h3>求根并求特征空间</h3>
      <Formula tex={"\\Delta=\\operatorname{tr}(A)^2-4\\det(A)=" + data.discriminant.tex}
        plain={"Δ = tr(A)² − 4det(A) = " + data.discriminant.text} />
      <Formula tex={"\\lambda=\\frac{\\operatorname{tr}(A)\\pm\\sqrt{\\Delta}}{2}"}
        plain="λ = (tr(A) ± √Δ) / 2" />
      <p>将每个根代入齐次方程 (A − λI)v = 0，得到相应的特征空间。</p>
      {data.roots.map(({value, vectors, shifted}, i) => <div className="spectrum-step-root" key={i}>
        <Formula tex={"\\lambda=" + value.tex + ":\\quad A-\\lambda I=" + matrixTex(shifted)}
          plain={"λ = " + value.text + ", A − λI = " + matrixText(shifted)} />
        <Formula tex={"\\ker(A-\\lambda I)=\\operatorname{span}\\left\\{" + vectors.map(vectorTex).join(",\\;") + "\\right\\}"}
          plain={"ker(A − λI) = span " + basisText(vectors)} />
      </div>)}
    </li>
    <li><h3>{check ? "验算 AP = PD" : "判断是否可以对角化"}</h3>
      {check ? <>
        <p>把特征向量按列排成 P，再按同一顺序将对应特征值放在 D 的对角线上。</p>
        <div className="spectrum-matrix-pair">
          <Formula tex={"AP=" + matrixTex(check.AP)} plain={"AP = " + matrixText(check.AP)} />
          <Formula tex={"PD=" + matrixTex(check.PD)} plain={"PD = " + matrixText(check.PD)} />
        </div>
        {check.verified && <p className="spectrum-verified"><Icon name="check" />对应元素精确相等，故 P⁻¹AP = D。</p>}
      </> : <p>{data.detail}</p>}
    </li>
  </ol>;
}

const unit = [[0,0],[1,0],[1,1],[0,1]];
const gridLines = [-2,-1,0,1,2].flatMap(i => [[[-2,i],[2,i]],[[i,-2],[i,2]]]);
const orientationLabels = { preserved: "方向保持", reversed: "方向翻转", degenerate: "图形退化" };

function SpectrumDiagram({ data, progress, setProgress }) {
  const t = progress / 100;
  const [[a,b],[c,d]] = data.graph.matrix;
  const scale = Math.max(1, Math.abs(a)+Math.abs(b), Math.abs(c)+Math.abs(d));
  const area = spectrumAreaAt(data, progress);
  // Use the same coordinate scale at both ends of the interpolation.
  const project = ([x,y]) => [165 + 86 * x, 112 - 86 * y];
  const original = ([x,y]) => [x / scale, y / scale];
  const transform = ([x,y]) => [x * (1-t) / scale + t * (a/scale*x + b/scale*y), y * (1-t) / scale + t * (c/scale*x + d/scale*y)];
  const polygon = points => points.map(point => project(point).join(",")).join(" ");
  function line(ends, props) {
    const [[x1,y1],[x2,y2]] = ends.map(project);
    return <line x1={x1} x2={x2} y1={y1} y2={y2} {...props} />;
  }
  return <div className="spectrum-graph">
    <div className="spectrum-plot-card">
      <figure>
        <svg viewBox="0 0 330 224" role="img" aria-label={data.graph.directions.length
          ? "原单位方格、变换后的方格与实特征方向" : "原单位方格与变换后的方格"}>
          {gridLines.map((ends, i) => line(ends.map(original), {key:i, className:"graph-reference-grid"}))}
          {gridLines.map((ends, i) => line(ends.map(transform), {key:i, className:"graph-warp-grid"}))}
          {line([[-1.85,0],[1.85,0]], {className:"graph-axis"})}
          {line([[0,-1.17],[0,1.17]], {className:"graph-axis"})}
          <text x="314" y="106" className="graph-axis-label" aria-hidden="true">x</text>
          <text x="172" y="20" className="graph-axis-label" aria-hidden="true">y</text>
          <polygon points={polygon(unit.map(original))} className="graph-unit" />
          <polygon points={polygon(unit.map(transform))} className="graph-image" />
          {data.graph.directions.map(([x,y], i) => {
            const length = Math.hypot(x,y);
            if (!Number.isFinite(length) || length === 0) return null;
            const u = 2*x/length, v = 2*y/length;
            return line([[-u,-v],[u,v]], {key:i, className:"graph-eigen", stroke:colors[i]});
          })}
          {unit.map((point, i) => {
            const [cx,cy] = project(transform(point));
            return <circle key={i} cx={cx} cy={cy} r="3" fill="#6a57b2" />;
          })}
        </svg>
        <figcaption><span className="graph-legend graph-legend-unit">原单位方格</span><span className="graph-legend graph-legend-image">变换后的方格</span>
          {data.graph.directions.length > 0 && <span className="graph-legend graph-legend-direction">实特征方向</span>}</figcaption>
      </figure>
      <div className="spectrum-graph-controls">
        <div className="spectrum-scrub">
          <label htmlFor="spectrum-progress">变换进度</label><output htmlFor="spectrum-progress" aria-live="off">{progress}%</output>
        </div>
        <div className="spectrum-scrub-controls">
          <button type="button" aria-pressed={progress === 0} onClick={() => setProgress(0)}>初始</button>
          <input type="range" id="spectrum-progress" min={0} max={100} step={1} value={progress}
            style={{ "--progress": progress + "%" }} onChange={event => setProgress(Number(event.target.value))} />
          <button type="button" aria-pressed={progress === 100} onClick={() => setProgress(100)}>变换后</button>
        </div>
      </div>
    </div>
    <div className="spectrum-graph-context">
      <dl className="spectrum-graph-metrics">
        <div><dt>当前面积倍率</dt><dd>{area.text}</dd></div>
        <div><dt>当前图形</dt><dd>{orientationLabels[area.orientation]}</dd></div>
      </dl>
      <Formula tex={"\\det(A)=" + data.determinant.tex} plain={"det(A) = " + data.determinant.text} />
      <p>进度为 100% 时，面积倍率等于 det(A) 的绝对值。倍率为零时，方格退化成线段或点。</p>
      {data.graph.note && <p>{data.graph.note}</p>}
    </div>
  </div>;
}

export function SpectrumPanel({ panelRef, data, copy, back }) {
  const [tab, setTab] = useState(0);
  const [progress, setProgress] = useState(100);
  const { status, renderer } = useSyncExternalStore(subscribeToMath, getMathState);
  const mobile = useSyncExternalStore(subscribeToMobile, isMobile);
  const [id] = names[tab];
  useEffect(() => {
    if (getMathState().status === "idle") loadMath();
  }, []);
  function select(index) {
    setTab(index);
    if (mobile) requestAnimationFrame(() => panelRef.current?.scrollIntoView({ block: "start" }));
  }
  function navigate(event) {
    const keys = {ArrowRight:(tab+1)%3, ArrowLeft:(tab+2)%3, Home:0, End:2};
    if (!Object.hasOwn(keys, event.key)) return;
    event.preventDefault();
    select(keys[event.key]);
    event.currentTarget.querySelectorAll("[role=tab]")[keys[event.key]].focus({preventScroll:true});
  }
  const tabs = <div className={"spectrum-tabs" + (mobile ? " spectrum-mobile-tabs" : "")} style={{ "--active-tab": tab }}
    role="tablist" aria-label="特征分析视图" onKeyDown={navigate}>
      {names.map(([tabId, title, icon], i) => <button type="button" key={tabId} role="tab" id={"spectrum-tab-" + tabId}
        tabIndex={i === tab ? 0 : -1} aria-selected={i === tab} aria-controls="spectrum-view" onClick={() => select(i)}><Icon name={icon} />{title}</button>)}
  </div>;
  return <section ref={panelRef} tabIndex={-1} className="el-card panel result-panel spectrum-panel" aria-labelledby="resultHeading">
    <header className="panel-head el-card__header"><h2 id="resultHeading">特征分析</h2>
      <div className="result-actions"><Button kind="text" className="back-to-input" onClick={back}>返回输入</Button>
        <Button kind="text" symbol="copy" onClick={copy}>复制</Button></div>
    </header>
    {mobile ? createPortal(tabs, document.body) : tabs}
    {status !== "ready" && <div className="spectrum-math-status" data-failed={status === "failed"}>
      <Icon name="info" />
      <span role="status">{status === "failed" ? "公式排版加载失败，当前显示纯文本公式。" : "正在加载公式排版…"}</span>
      {status === "failed" && <Button kind="soft" onClick={loadMath}>重试公式排版</Button>}
    </div>}
    <div className="spectrum-view" id="spectrum-view" role="tabpanel" tabIndex={0} aria-labelledby={"spectrum-tab-" + id} key={id}>
      <FormulaRenderer.Provider value={renderer}>
        {tab === 0 ? <SpectrumResult data={data} /> : tab === 1 ? <SpectrumSteps data={data} />
          : <SpectrumDiagram data={data} progress={progress} setProgress={setProgress} />}
      </FormulaRenderer.Provider>
    </div>
  </section>;
}
