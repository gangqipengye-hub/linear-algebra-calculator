import { createContext, useContext, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { asText } from "../dist/js/math.js";
import { Button, Icon } from "./ui.jsx";

const matrixTex = rows => "\\begin{pmatrix}" + rows.map(row => row.map(entry => entry.tex).join("&")).join("\\\\") + "\\end{pmatrix}";
const vectorTex = entries => matrixTex(entries.map(entry => [entry]));
const names = [["result", "结果", "result"], ["steps", "推导", "layers"], ["diagram", "图解", "grid"]];
const colors = ["#6950bf", "#007b78"];
const mobileQuery = window.matchMedia("(max-width: 740px)");
function subscribeToMobile(onChange) {
  mobileQuery.addEventListener("change", onChange);
  return () => mobileQuery.removeEventListener("change", onChange);
}
const isMobile = () => mobileQuery.matches;
const FormulaRenderer = createContext(null);
let mathRequest, loadedMath;

function loadMath() {
  if (!mathRequest) {
    const stylesheet = document.createElement("link");
    stylesheet.rel = "stylesheet";
    stylesheet.href = new URL("./spectrum-math.css", import.meta.url).href;
    const ready = new Promise((resolve, reject) => {
      stylesheet.onload = resolve;
      stylesheet.onerror = reject;
    });
    document.head.append(stylesheet);
    // Resolve against the built workbench so the same files load in Android's asset WebView.
    const script = new URL("./spectrum-math.js", import.meta.url).href;
    mathRequest = Promise.all([import(script), ready]).then(([renderer]) => {
      loadedMath = renderer;
      return renderer;
    }).catch(error => {
      stylesheet.remove();
      mathRequest = undefined;
      throw error;
    });
  }
  return mathRequest;
}

function Formula({ tex }) {
  const { renderToString } = useContext(FormulaRenderer);
  const html = useMemo(() => renderToString(tex, { throwOnError: false, trust: false }), [renderToString, tex]);
  return <div className="spectrum-formula" dangerouslySetInnerHTML={{ __html: html }} />;
}

function EigenCard({ root, index }) {
  return <article className="eigen-card" style={{ "--eigen-color": colors[index] }}>
    <h3>{root.multiplicity === 2 ? "二重特征值" : "特征值 " + (index + 1)}</h3>
    <Formula tex={"\\lambda = " + root.value.tex} />
    <p>特征空间基 · 维数 {root.vectors.length}</p>
    <Formula tex={"\\left\\{" + root.vectors.map(vectorTex).join(",\\;") + "\\right\\}"} />
  </article>;
}

function SpectrumResult({ data }) {
  const check = data.diagonalization;
  return <>
    <div className="spectrum-summary">
      <h3>{data.value}</h3>
      <p>{data.detail}</p>
    </div>
    <div className="spectrum-eigen-grid">{data.roots.map((root, i) => <EigenCard key={i} root={root} index={i} />)}</div>
    {check && <div className="spectrum-factor">
      <div className="spectrum-factor-title"><h3>对角化矩阵</h3>{check.verified && <span><Icon name="check" />AP = PD</span>}</div>
      <div className="spectrum-eigen-grid">
        <Formula tex={"P = " + matrixTex(check.P)} />
        <Formula tex={"D = " + matrixTex(check.D)} />
      </div>
    </div>}
  </>;
}

function SpectrumSteps({ data }) {
  const check = data.diagonalization;
  return <ol className="spectrum-steps">
    <li><h3>写出特征多项式</h3>
      <Formula tex={"p(\\lambda)=\\det(\\lambda I-A)=" + data.polynomial.tex} />
      <Formula tex={"\\operatorname{tr}(A)=" + data.trace.tex + ",\\quad \\det(A)=" + data.determinant.tex} />
    </li>
    <li><h3>求根并求特征空间</h3>
      <Formula tex={"\\Delta=\\operatorname{tr}(A)^2-4\\det(A)=" + data.discriminant.tex} />
      <Formula tex={"\\lambda=\\frac{\\operatorname{tr}(A)\\pm\\sqrt{\\Delta}}{2}"} />
      <p>将每个根代入齐次方程 (A − λI)v = 0，得到相应的特征空间。</p>
      {data.roots.map(({value, vectors, shifted}, i) => <div className="spectrum-step-root" key={i}>
        <Formula tex={"\\lambda=" + value.tex + ":\\quad A-\\lambda I=" + matrixTex(shifted)} />
        <Formula tex={"\\ker(A-\\lambda I)=\\operatorname{span}\\left\\{" + vectors.map(vectorTex).join(",\\;") + "\\right\\}"} />
      </div>)}
    </li>
    <li><h3>{check ? "验算 AP = PD" : "判断是否可以对角化"}</h3>
      {check ? <>
        <p>把特征向量按列排成 P，再按同一顺序将对应特征值放在 D 的对角线上。</p>
        <Formula tex={"AP=" + matrixTex(check.AP)} />
        <Formula tex={"PD=" + matrixTex(check.PD)} />
        {check.verified && <p className="spectrum-verified"><Icon name="check" />对应元素精确相等，故 P⁻¹AP = D。</p>}
      </> : <p>{data.detail}</p>}
    </li>
  </ol>;
}

const unit = [[0,0],[1,0],[1,1],[0,1]];
const gridLines = [-2,-1,0,1,2].flatMap(i => [[[-2,i],[2,i]],[[i,-2],[i,2]]]);

function SpectrumDiagram({ data, progress, setProgress }) {
  const t = progress / 100;
  const [[a,b],[c,d]] = data.graph.matrix;
  const scale = Math.max(1, Math.abs(a)+Math.abs(b), Math.abs(c)+Math.abs(d));
  // Use the same coordinate scale at both ends of the interpolation.
  const project = ([x,y]) => [165 + 86 * x, 124 - 86 * y];
  const transform = ([x,y]) => [x * (1-t) / scale + t * (a/scale*x + b/scale*y), y * (1-t) / scale + t * (c/scale*x + d/scale*y)];
  const polygon = points => points.map(point => project(point).join(",")).join(" ");
  function line(ends, props) {
    const [[x1,y1],[x2,y2]] = ends.map(project);
    return <line x1={x1} x2={x2} y1={y1} y2={y2} {...props} />;
  }
  return <div className="spectrum-graph">
    <figure>
      <svg viewBox="0 0 330 248" role="img" aria-label="单位方格经矩阵变换后的形状，以及实特征方向">
        {gridLines.map((ends, i) => line(ends.map(transform), {key:i, className:"graph-warp-grid"}))}
        {line([[-1.85,0],[1.85,0]], {className:"graph-axis"})}
        {line([[0,-1.35],[0,1.35]], {className:"graph-axis"})}
        <polygon points={polygon(unit.map(point => point.map(n => n / scale)))} className="graph-unit" />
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
    <label className="spectrum-scrub" htmlFor="spectrum-progress"><span>变换进度</span><output>{progress}%</output></label>
    <input type="range" id="spectrum-progress" min={0} max={100} step={1} value={progress} onChange={event => setProgress(Number(event.target.value))} />
    {data.graph.note && <p>{data.graph.note}</p>}
    <Formula tex={"\\det(A)=" + data.determinant.tex} />
    <p>行列式的绝对值是面积倍率。最终面积为零时，图形退化成线段或点。</p>
  </div>;
}

export function SpectrumPanel({ panelRef, data, copy, back }) {
  const [tab, setTab] = useState(0);
  const [progress, setProgress] = useState(100);
  const [renderer, setRenderer] = useState(loadedMath);
  const mobile = useSyncExternalStore(subscribeToMobile, isMobile);
  const [id] = names[tab];
  useEffect(() => {
    let active = true;
    loadMath().then(
      math => { if (active) setRenderer(math); },
      () => { if (active) setRenderer(null); }
    );
    return () => { active = false; };
  }, []);
  function select(index) {
    setTab(index);
    if (mobile) panelRef.current.scrollIntoView({block:"start"});
  }
  function navigate(event) {
    const keys = {ArrowRight:(tab+1)%3, ArrowLeft:(tab+2)%3, Home:0, End:2};
    if (!Object.hasOwn(keys, event.key)) return;
    event.preventDefault();
    select(keys[event.key]);
    event.currentTarget.querySelectorAll("[role=tab]")[keys[event.key]].focus({preventScroll:true});
  }
  const tabs = <div className={"spectrum-tabs" + (mobile ? " spectrum-mobile-tabs" : "")} role="tablist" aria-label="特征分析视图" onKeyDown={navigate}>
      {names.map(([tabId, title, icon], i) => <button type="button" key={tabId} role="tab" id={"spectrum-tab-" + tabId}
        tabIndex={i === tab ? 0 : -1} aria-selected={i === tab} aria-controls="spectrum-view" onClick={() => select(i)}><Icon name={icon} />{title}</button>)}
  </div>;
  return <section ref={panelRef} tabIndex={-1} className="el-card panel result-panel spectrum-panel" aria-labelledby="resultHeading">
    <header className="panel-head el-card__header"><h2 id="resultHeading">特征分析</h2>
      <div className="result-actions"><Button kind="text" className="back-to-input" onClick={back}>返回输入</Button>
        <Button kind="text" symbol="copy" onClick={copy}>复制</Button></div>
    </header>
    {mobile ? createPortal(tabs, document.body) : tabs}
    <div className="spectrum-view" id="spectrum-view" role="tabpanel" tabIndex={0} aria-labelledby={"spectrum-tab-" + id} key={id}>
      {renderer ? <FormulaRenderer.Provider value={renderer}>
        {tab === 0 ? <SpectrumResult data={data} /> : tab === 1 ? <SpectrumSteps data={data} />
          : <SpectrumDiagram data={data} progress={progress} setProgress={setProgress} />}
      </FormulaRenderer.Provider> : renderer === null
        ? <><p role="status">公式资源加载失败，以下为文本结果。</p><pre className="spectrum-formula">{asText("eigen2", data)}</pre></>
        : <p role="status">正在加载数学公式…</p>}
    </div>
  </section>;
}
