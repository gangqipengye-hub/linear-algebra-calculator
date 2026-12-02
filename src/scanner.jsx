import { useEffect, useRef, useState } from "react";
import { LIMIT, parseText, validateGrid } from "../dist/js/math.js";
import { imageCanvas, recognizeCanvas } from "../dist/js/ocr.js";
import { Button, Icon, Modal, Select, Status, TextArea } from "./ui.jsx";
import { augmentedTarget } from "./workbench.mjs";

const maxFileSize = 24 * 1024 * 1024;
const example = new URL("../assets/example-matrix.png", import.meta.url).href;
const initial = "正在读取图片…";
let queue = Promise.resolve();

export function Scanner({ file, close, pick, targets, active, label, apply }) {
  const [sample, setSample] = useState(false);
  const [source, setSource] = useState("");
  const [target, setTarget] = useState(active);
  const [values, setValues] = useState([]);
  const [warnings, setWarnings] = useState([]);
  const [crop, setCrop] = useState(null);
  const [mode, setMode] = useState("loading");
  const [status, setStatus] = useState(initial);
  const [error, setError] = useState("");
  const [draft, setDraft] = useState("");
  const image = useRef(null), origin = useRef(null), generation = useRef(0);
  const oversized = file && file.size > maxFileSize && !sample;

  useEffect(() => {
    if (sample) { setSource(example); return; }
    if (!file || file.size > maxFileSize) return;
    const url = URL.createObjectURL(file);
    setSource(url);
    return () => URL.revokeObjectURL(url);
  }, [file, sample]);
  useEffect(() => () => { generation.current++; }, []);

  function fail(message) {
    setMode("text");
    setDraft("");
    setStatus(message);
  }
  function run(selection, img = image.current) {
    if (!img?.naturalWidth) return;
    const id = ++generation.current;
    const current = () => id === generation.current;
    setMode("loading");
    setValues([]);
    setWarnings([]);
    setError("");
    setStatus("正在分析矩阵行列…");
    queue = queue.catch(() => {}).then(async () => {
      if (!current()) return;
      try {
        const record = await recognizeCanvas(imageCanvas(img, selection), (stage, progress) => {
          if (current()) setStatus(stage + (progress === null ? "…" : " " + progress + "%"));
        }, targets.includes(augmentedTarget) ? LIMIT + 1 : LIMIT);
        if (!current()) return;
        const columns = Math.max(...record.values.map(r => r.length));
        const ragged = record.values.some(r => r.length !== columns);
        setValues(record.values);
        setWarnings(record.warnings.map(([i, j]) => i + "," + j));
        setMode("grid");
        setStatus((record.fallback ? "已用字形匹配识别。 " : "") +
          (ragged ? "各行列数不一致，可在文本中调整。" : "已识别 " + record.values.length + " 行 " + columns + " 列。") +
          (record.warnings.length ? " 请核对标黄单元格。" : " 请对照原图核对。"));
      } catch (cause) {
        if (current()) fail(cause.message || "识别失败，请重新框选或手动输入。");
      }
    });
  }
  function position(e) {
    const bounds = e.currentTarget.getBoundingClientRect();
    const clamp = value => Math.min(1, Math.max(0, value));
    return { x: clamp((e.clientX - bounds.left) / bounds.width), y: clamp((e.clientY - bounds.top) / bounds.height) };
  }
  function rectangle(e) {
    const next = position(e), start = origin.current;
    return { x: Math.min(next.x, start.x), y: Math.min(next.y, start.y), w: Math.abs(next.x - start.x), h: Math.abs(next.y - start.y) };
  }
  function accept() {
    try {
      const maxColumns = target === augmentedTarget ? LIMIT + 1 : LIMIT;
      const data = mode === "text" ? parseText(draft, maxColumns) : values;
      validateGrid(data, "矩阵", maxColumns);
      apply(target, data);
    } catch (cause) { setError(cause.message); }
  }
  if (!source) return <Modal title="截图识别" close={close}>
    <div className="upload-pad">
      <Icon name="scan" />
      <p>选择、拖入或粘贴一张含矩阵的截图。</p>
      <Button kind="primary" symbol="upload" onClick={pick}>选择图片</Button>
    </div>
    {oversized && <p className="field-error" role="alert">图片超过 24 MB，请先裁剪或缩小。</p>}
    <div className="dialog-actions"><Button symbol="image" onClick={() => setSample(true)}>试用示例截图</Button></div>
  </Modal>;
  const columns = Math.max(1, ...values.map(r => r.length));
  return <Modal title="识别并核对矩阵" close={close} wide footer={<>
    {error && <p className="field-error" role="alert">{error}</p>}
    <div className="dialog-actions">
      <Button className="push-left" symbol="image" onClick={pick}>更换图片</Button>
      <Button onClick={close}>取消</Button>
      <Button kind="primary" symbol="check" disabled={mode === "loading"} onClick={accept}>确认填入</Button>
    </div>
  </>}>
    <div className="ocr-layout">
      <section className="preview-pane">
        <h3>原图</h3>
        <p className="source-name">{sample ? "示例矩阵.png" : (file?.name || "剪贴板截图")}</p>
        <div className="preview-wrap"><div className="crop-stage"
          onPointerDown={e => { if (e.button !== 0 || !image.current?.naturalWidth) return; origin.current = position(e); e.currentTarget.setPointerCapture(e.pointerId); }}
          onPointerMove={e => { if (origin.current) setCrop(rectangle(e)); }}
          onPointerUp={e => {
            if (!origin.current) return;
            const rect = rectangle(e); origin.current = null;
            const next = rect.w > .025 && rect.h > .025 ? rect : null;
            setCrop(next);
            run(next);
          }}
          onPointerCancel={() => { origin.current = null; }}>
          <img ref={image} src={source} alt="待识别的矩阵截图" draggable="false"
            onLoad={e => run(null, e.currentTarget)}
            onError={() => fail("此浏览器无法读取这张图片，可更换为 PNG、JPEG 或 WebP。")} />
          {crop && <div className="crop-rect" style={{ left: crop.x * 100 + "%", top: crop.y * 100 + "%", width: crop.w * 100 + "%", height: crop.h * 100 + "%" }} />}
        </div></div>
        <p className="small">框选单个矩阵，可提高识别准确率。</p>
        <div className="crop-tools">
          <Button kind="text" symbol="crop" onClick={() => run(crop)}>重新识别</Button>
          <Button kind="text" onClick={() => { setCrop(null); run(null); }}>恢复全图</Button>
        </div>
      </section>
      <section className="review-pane">
        <div className="review-head"><h3>识别结果</h3><label className="small">填入
          <Select aria-label="识别结果填入位置" value={target} onChange={e => { setTarget(e.target.value); setError(""); }}>
            {targets.map(name => <option key={name} value={name}>{label(name)}</option>)}
          </Select>
        </label></div>
        {target === augmentedTarget && <p className="small">最后一列填入向量 b，其余各列填入矩阵 A。</p>}
        <Status>{status}</Status>
        {mode === "grid" && <>
          <div className="matrix-stage review-grid">
            <table className="matrix-editor" aria-label="识别结果" style={{ minWidth: 33 + columns * 51 }}>
              <thead><tr><th scope="col" aria-label="行号">#</th>
                {Array.from({ length: columns }, (_, j) => <th scope="col" key={j}>{j + 1}</th>)}
              </tr></thead>
              <tbody>{values.map((row, i) => <tr key={i}><th scope="row">{i + 1}</th>
                {Array.from({ length: columns }, (_, j) => {
                  if (j >= row.length) return <td className="review-missing" key={j}>–</td>;
                  const id = i + "," + j;
                  return <td className={warnings.includes(id) ? "uncertain" : undefined} key={j}><input
                    type="text" autoComplete="off" spellCheck={false} maxLength={40} value={row[j]}
                    aria-label={"识别矩阵 第 " + (i + 1) + " 行第 " + (j + 1) + " 列"}
                    onFocus={e => e.target.select()}
                    onChange={e => {
                      const value = e.target.value;
                      setValues(old => old.map((r, ri) => ri === i ? r.map((v, ci) => ci === j ? value : v) : r));
                      setWarnings(old => old.filter(key => key !== id));
                      setError("");
                    }} /></td>;
                })}
              </tr>)}</tbody>
            </table>
          </div>
          <Button kind="text" symbol="text" onClick={() => {
            setDraft(values.map(row => row.join("\t")).join("\n")); setMode("text");
          }}>按文本编辑行列</Button>
        </>}
        {mode === "text" && <TextArea aria-label="识别结果文本" spellCheck={false}
          value={draft} onChange={e => { setDraft(e.target.value); setError(""); }}
          placeholder="每行一行，空格分列" />}
      </section>
    </div>
  </Modal>;
}
