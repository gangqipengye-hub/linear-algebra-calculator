#!/usr/bin/env python3
"""Rebuild the software-copyright identification package under docs/copyright/.

Reads original project source and docs/copyright/用户手册.md.
Writes the source listing (text + PDF), the page-count note, and the manual
PDF and Word file. Does not contact any registration website.

    python3 docs/copyright/generate.py
"""

from __future__ import annotations

import html
import os
import re
import shutil
import signal
import struct
import subprocess
import sys
import time
import unicodedata
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = Path(__file__).resolve().parent
MANUAL_MD = OUT / "用户手册.md"
FORM_MD = OUT / "申请表填写说明.md"
README_MD = OUT / "README.md"

SOFTWARE = "kotomino线性代数计算器"
VERSION = "V1.0.6"
HEADER = f"{SOFTWARE} {VERSION}"
OWNER = "【著作权人法定姓名】"
LINES_PER_PAGE = 50
COLUMNS = 92

# Reading order: core program first, then the stylesheet (it absorbs the
# middle pages that the 30+30 rule omits), then the remaining original
# modules, tests, and the Android wrapper.
SOURCE_FILES = [
    "dist/index.html",
    "dist/js/math.js",
    "dist/js/ocr.js",
    "src/workspace.jsx",
    "dist/style.css",
    "dist/js/icons.js",
    "dist/mark.svg",
    "scripts/build.mjs",
    "scripts/serve.mjs",
    "src/effects.jsx",
    "src/spectrum-math.mjs",
    "src/keypad.jsx",
    "src/ui.jsx",
    "src/workbench.mjs",
    "src/scanner.jsx",
    "src/spectrum.jsx",
    "tests/math.test.mjs",
    "tests/ocr.test.mjs",
    "tests/workbench.test.mjs",
    "android/app/src/main/java/io/github/gangqipengyehub/kotomino/MainActivity.java",
    "android/app/src/main/AndroidManifest.xml",
    "android/app/src/main/res/drawable/ic_kotomino.xml",
    "android/app/src/main/res/values/strings.xml",
    "android/app/src/main/res/values/styles.xml",
    "android/app/src/main/res/values-v27/styles.xml",
    "android/app/build.gradle",
    "android/build.gradle",
    "android/settings.gradle",
    "android/gradle.properties",
]

MUST_APPEAR = [
    "dist/js/math.js",
    "dist/js/ocr.js",
    "src/workspace.jsx",
    "src/scanner.jsx",
    "src/spectrum.jsx",
    "tests/math.test.mjs",
    "android/app/src/main/java/io/github/gangqipengyehub/kotomino/MainActivity.java",
]

EXCLUSIONS = [
    ("dist/js/workspace.js、dist/js/workspace.css、dist/js/spectrum-math.js、dist/js/spectrum-math.css",
     "esbuild 生成的打包结果，内含 React、Element Plus、KaTeX 等第三方代码，不是本项目手写源程序。"),
    ("dist/ocr/（含 tesseract、wasm、eng.traineddata 及其中的许可证文本）",
     "随包分发的第三方识别引擎、模型和许可证，不是本项目原创源程序。"),
    ("dist/licenses/", "第三方组件许可证文本。"),
    ("dist/assets/", "示例图片等二进制资源，不是源程序。"),
    ("package.json、package-lock.json",
     "依赖清单。package.json 的 version 字段是 1.0.0，与登记版本 V1.0.6 不是同一编号，故不排入源程序页，避免把 1.0.0 印成登记版本。"),
    ("LICENSE、README.md",
     "许可证与仓库说明。LICENSE 中的 “gangqipengye-hub and kotomino contributors” 不是著作权人法定姓名，不写入申请表，也不作为源程序页眉。"),
    ("android/gradlew、android/gradlew.bat、android/gradle/wrapper/",
     "上游 Gradle Wrapper 脚本与二进制，不是为本应用编写的源程序。"),
    ("docs/copyright/", "本登记材料及其生成脚本，不属于 V1.0.6 软件源程序。"),
    ("node_modules/ 与构建目录", "第三方依赖和本地构建产物。"),
]


def char_width(ch: str) -> int:
    kind = unicodedata.east_asian_width(ch)
    return 2 if kind in {"W", "F", "A"} else 1


def display_width(text: str) -> int:
    return sum(char_width(ch) for ch in text)


def wrap_line(line: str, columns: int = COLUMNS) -> list[str]:
    if display_width(line) <= columns:
        return [line]
    chunks: list[str] = []
    rest = line
    while rest:
        if display_width(rest) <= columns:
            chunks.append(rest)
            break
        acc = 0
        cut = 0
        for index, ch in enumerate(rest):
            width = char_width(ch)
            if acc + width > columns:
                break
            acc += width
            cut = index + 1
        if cut == 0:
            cut = 1
        chunks.append(rest[:cut])
        rest = "\\ " + rest[cut:]
    return chunks


def banner(rel: str) -> str:
    label = f"===== 文件：{rel} ====="
    suffix = Path(rel).suffix
    if suffix in {".html", ".xml", ".svg"}:
        return f"<!-- {label} -->"
    if suffix in {".properties"}:
        return f"# {label}"
    if suffix == ".gradle":
        return f"// {label}"
    return f"/* {label} */"


def load_listing() -> tuple[list[tuple[str, str, bool]], dict[str, int]]:
    """Return printed rows (path, text, is_banner) and raw line counts."""
    rows: list[tuple[str, str, bool]] = []
    raw_counts: dict[str, int] = {}
    for rel in SOURCE_FILES:
        path = ROOT / rel
        if not path.is_file():
            sys.exit(f"缺少源文件：{rel}")
        text = path.read_text(encoding="utf-8")
        if text.startswith("\ufeff"):
            text = text[1:]
        raw_lines = text.splitlines()
        raw_counts[rel] = len(raw_lines)
        rows.append((rel, banner(rel), True))
        for line in raw_lines:
            for piece in wrap_line(line):
                rows.append((rel, piece, False))
    return rows, raw_counts


def paginate(rows: list[tuple[str, str, bool]]) -> list[list[tuple[str, str, bool]]]:
    pages = [rows[index:index + LINES_PER_PAGE] for index in range(0, len(rows), LINES_PER_PAGE)]
    if not pages:
        sys.exit("没有可分页的源程序。")
    for page in pages[:-1]:
        if len(page) != LINES_PER_PAGE:
            sys.exit("分页错误：非末页不足 50 行。")
    return pages


def submission_indexes(page_count: int) -> list[int]:
    if page_count <= 60:
        return list(range(page_count))
    return list(range(30)) + list(range(page_count - 30, page_count))


def file_pages(pages: list[list[tuple[str, str, bool]]]) -> dict[str, list[int]]:
    found: dict[str, list[int]] = {rel: [] for rel in SOURCE_FILES}
    for number, page in enumerate(pages, start=1):
        seen: set[str] = set()
        for rel, _text, _banner in page:
            if rel not in seen:
                found[rel].append(number)
                seen.add(rel)
    return found


def ranges(numbers: list[int]) -> str:
    if not numbers:
        return "（无）"
    groups: list[str] = []
    start = prev = numbers[0]
    for number in numbers[1:]:
        if number == prev + 1:
            prev = number
            continue
        groups.append(f"{start}" if start == prev else f"{start}–{prev}")
        start = prev = number
    groups.append(f"{start}" if start == prev else f"{start}–{prev}")
    return "、".join(f"第 {item} 页" for item in groups)


def escape_html(text: str) -> str:
    return html.escape(text, quote=False)


def source_html(pages: list[list[tuple[str, str, bool]]], selected: list[int]) -> str:
    sheets = []
    for index in selected:
        number = index + 1
        body = "\n".join(escape_html(text) for _rel, text, _banner in pages[index])
        sheets.append(
            f'<section class="sheet"><header><span>{escape_html(HEADER)}</span>'
            f"<span>第 {number} 页</span></header><pre>{body}</pre></section>"
        )
    return f"""<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<title>{escape_html(HEADER)} 源代码鉴别材料</title>
<style>
  @page {{ size: A4; margin: 0; }}
  * {{ box-sizing: border-box; }}
  html, body {{ margin: 0; padding: 0; }}
  .sheet {{
    width: 210mm; height: 297mm; padding: 10mm 12mm 8mm;
    break-after: page; page-break-after: always; overflow: hidden;
  }}
  .sheet:last-child {{ break-after: auto; page-break-after: auto; }}
  header {{
    height: 8mm; display: flex; justify-content: space-between; align-items: flex-end;
    border-bottom: 0.25mm solid #222; font-family: "WenQuanYi Micro Hei", sans-serif;
    font-size: 10pt; color: #111; padding-bottom: 1mm; margin-bottom: 1.5mm;
  }}
  pre {{
    margin: 0; white-space: pre; overflow: hidden;
    font-family: "WenQuanYi Micro Hei Mono", "WenQuanYi Micro Hei", monospace;
    font-size: 8pt; line-height: 5.15mm; height: calc(5.15mm * 50);
  }}
</style>
</head>
<body>
{''.join(sheets)}
</body>
</html>
"""


def source_text(pages: list[list[tuple[str, str, bool]]], selected: list[int]) -> str:
    blocks = []
    for index in selected:
        number = index + 1
        right = f"第 {number} 页"
        gap = max(2, COLUMNS - display_width(HEADER) - display_width(right))
        head = HEADER + (" " * gap) + right
        code = "\n".join(text for _rel, text, _banner in pages[index])
        rule = "-" * COLUMNS
        blocks.append(f"{head}\n{rule}\n{code}")
    return "\f".join(blocks) + "\n"


def page_note(pages, raw_counts, selected, manual_pages: int | None) -> str:
    total = len(pages)
    printed = sum(len(page) for page in pages)
    raw_total = sum(raw_counts.values())
    banner_count = len(SOURCE_FILES)
    continuation = printed - raw_total - banner_count
    chosen = [index + 1 for index in selected]
    if total <= 60:
        rule = f"全本共 {total} 页，不足 60 页，源代码鉴别材料提交全部页。"
    else:
        rule = (
            f"全本共 {total} 页，超过 60 页。按软件著作权登记对源程序鉴别材料的通常要求，"
            f"提交前连续 30 页和后连续 30 页，即第 1–30 页和第 {total - 29}–{total} 页，合计 {len(chosen)} 页。"
            f"第 31–{total - 30} 页属于同一套连续页码，未装入提交件。"
        )
    located = file_pages(pages)
    chosen_set = set(chosen)
    lines = [
        f"# 源代码页数说明",
        "",
        f"软件全称：{SOFTWARE}",
        f"版本号：{VERSION}",
        f"著作权人：{OWNER}",
        "",
        "本文件由 `docs/copyright/generate.py` 根据当前源程序重新生成。页眉软件名称和版本号使用上述全称与 V1.0.6，不使用 package.json 里的 1.0.0。",
        "",
        "## 页数",
        "",
        f"- 纳入范围的原创源程序物理行数（不含生成脚本添加的文件分隔行，也不把折行算成新的源程序行）：**{raw_total}** 行。申请表「源程序量」建议填写这个行数。",
        f"- 文件分隔行：{banner_count} 行。超长行折行后多出的续行：{continuation} 行。",
        f"- 打印行数：{printed} 行。每页正文 {LINES_PER_PAGE} 行，末页 {len(pages[-1])} 行。页眉单独占一行，不计入这 {LINES_PER_PAGE} 行。",
        f"- 全本页数：**{total}** 页。提交件页数：**{len(chosen)}** 页。",
        f"- {rule}",
        "",
        "提交件页码沿用全本页码，不从第 31 页重新起算。文本件用换页符分隔各页，页眉右侧页码与 PDF 一致。",
        "",
        "折行只发生在打印件中：一行的显示宽度超过 92 列时，后续片段以「\\ 」起行。把以「\\ 」开头的行接回上一行并去掉这两个字符，即恢复源文件中的那一行。源文件本身没有被改写。",
        "",
        "## 各文件所在页",
        "",
        "| 文件 | 物理行数 | 全本页码 | 进入提交件 |",
        "| --- | ---: | --- | --- |",
    ]
    for rel in SOURCE_FILES:
        numbers = located[rel]
        submitted = [number for number in numbers if number in chosen_set]
        if not numbers:
            state = "否"
        elif len(submitted) == len(numbers):
            state = "是"
        elif submitted:
            state = "部分（中间页未装订）"
        else:
            state = "否（整段落在未装订的中间页）"
        lines.append(f"| `{rel}` | {raw_counts[rel]} | {ranges(numbers)} | {state} |")
    lines += [
        "",
        "## 收录范围",
        "",
        "收录本项目手写的网页源程序（含放在 `dist/` 下、但不是构建打包产物的 `math.js`、`ocr.js`、`icons.js`、`style.css`、`index.html`、`mark.svg`）、`src/`、`scripts/build.mjs`、`scripts/serve.mjs`、`tests/`，以及为本应用编写的 Android Java、XML 和 Gradle 文件。",
        "",
        "不收录：",
        "",
    ]
    for path, reason in EXCLUSIONS:
        lines.append(f"- `{path}`：{reason}")
    lines += [
        "",
        "## 文档鉴别材料",
        "",
    ]
    if manual_pages:
        if manual_pages <= 60:
            lines.append(f"《用户手册》PDF 共 {manual_pages} 页，不足 60 页，文档鉴别材料提交全文。")
        else:
            lines.append(f"《用户手册》PDF 共 {manual_pages} 页。若登记要求文档也只交前 30 页和后 30 页，请按该 PDF 的原页码摘取，不要重编页码。")
    else:
        lines.append("《用户手册》PDF 尚未生成。")
    lines += [
        "",
        f"手册页眉为「{HEADER}」，页脚著作权人写 {OWNER}。正式提交前，申请人须把该占位符换成自己的法定姓名后重新生成本材料。",
        "",
    ]
    return "\n".join(lines)


def find_chrome() -> str:
    env = os.environ.get("CHROME") or os.environ.get("CHROME_PATH")
    candidates = [env, "/usr/local/bin/google-chrome", "/usr/bin/google-chrome",
                  "/usr/bin/chromium", "/usr/bin/chromium-browser"]
    for candidate in candidates:
        if candidate and Path(candidate).is_file():
            return candidate
    found = shutil.which("google-chrome") or shutil.which("chromium") or shutil.which("chromium-browser")
    if found:
        return found
    sys.exit("未找到 Chrome 或 Chromium，无法生成 PDF。可设置环境变量 CHROME 指向浏览器可执行文件。")


def print_pdf(chrome: str, html_path: Path, pdf_path: Path) -> None:
    if pdf_path.exists():
        pdf_path.unlink()
    command = [
        chrome, "--headless=new", "--disable-gpu", "--no-sandbox",
        "--disable-dev-shm-usage", "--no-pdf-header-footer",
        f"--print-to-pdf={pdf_path}", html_path.as_uri(),
    ]
    proc = subprocess.Popen(command, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
    stable = 0
    last = -1
    started = time.time()
    while time.time() - started < 90:
        if pdf_path.exists():
            size = pdf_path.stat().st_size
            if size > 2000 and size == last:
                stable += 1
                if stable >= 4:
                    break
            else:
                stable = 0
            last = size
        if proc.poll() is not None:
            break
        time.sleep(0.25)
    if proc.poll() is None:
        proc.send_signal(signal.SIGTERM)
        try:
            proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            proc.kill()
            proc.wait(timeout=5)
    if not pdf_path.exists() or pdf_path.stat().st_size < 2000:
        error = ""
        if proc.stderr:
            error = proc.stderr.read().decode("utf-8", "replace")[:800]
        sys.exit(f"未能生成 PDF：{pdf_path}\n{error}")


def pdf_page_count(path: Path) -> int:
    data = path.read_bytes()
    return len(re.findall(rb"/Type\s*/Page(?!s)", data))


INLINE = re.compile(r"(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\))")


def inline_html(text: str) -> str:
    parts: list[str] = []
    cursor = 0
    for match in INLINE.finditer(text):
        parts.append(escape_html(text[cursor:match.start()]))
        token = match.group(0)
        if token.startswith("**"):
            parts.append(f"<strong>{escape_html(token[2:-2])}</strong>")
        elif token.startswith("`"):
            parts.append(f"<code>{escape_html(token[1:-1])}</code>")
        else:
            label, url = token[1:-1].split("](", 1)
            parts.append(f'<a href="{escape_html(url)}">{escape_html(label)}</a>')
        cursor = match.end()
    parts.append(escape_html(text[cursor:]))
    return "".join(parts)


def parse_markdown(text: str) -> list[dict]:
    blocks: list[dict] = []
    lines = text.replace("\r\n", "\n").split("\n")
    index = 0
    while index < len(lines):
        line = lines[index]
        if not line.strip():
            index += 1
            continue
        if line.startswith("```"):
            language = line[3:].strip()
            index += 1
            body: list[str] = []
            while index < len(lines) and not lines[index].startswith("```"):
                body.append(lines[index])
                index += 1
            index += 1
            blocks.append({"type": "code", "lang": language, "text": "\n".join(body)})
            continue
        if line.startswith("#"):
            level = len(line) - len(line.lstrip("#"))
            blocks.append({"type": "heading", "level": level, "text": line[level:].strip()})
            index += 1
            continue
        image = re.fullmatch(r"!\[([^\]]*)\]\(([^)]+)\)", line.strip())
        if image:
            blocks.append({"type": "image", "alt": image.group(1), "src": image.group(2)})
            index += 1
            continue
        if re.match(r"[-*] ", line):
            items = []
            while index < len(lines) and re.match(r"[-*] ", lines[index]):
                items.append(lines[index][2:].strip())
                index += 1
            blocks.append({"type": "list", "items": items})
            continue
        if re.match(r"\d+\. ", line):
            items = []
            while index < len(lines) and re.match(r"\d+\. ", lines[index]):
                items.append(re.sub(r"^\d+\. ", "", lines[index]).strip())
                index += 1
            blocks.append({"type": "olist", "items": items})
            continue
        paragraph = [line.strip()]
        index += 1
        while index < len(lines) and lines[index].strip() and not lines[index].startswith(("#", "```", "- ", "* ")) and not re.match(r"\d+\. ", lines[index]) and not re.fullmatch(r"!\[([^\]]*)\]\(([^)]+)\)", lines[index].strip()):
            paragraph.append(lines[index].strip())
            index += 1
        blocks.append({"type": "p", "text": " ".join(paragraph)})
    return blocks


MANUAL_CSS = """
@page {
  size: A4;
  margin: 18mm 16mm 16mm 16mm;
  @top-left { content: "kotomino线性代数计算器 V1.0.6"; font-family: "WenQuanYi Micro Hei", sans-serif; font-size: 9pt; color: #222; }
  @top-right { content: "用户手册  第 " counter(page) " 页"; font-family: "WenQuanYi Micro Hei", sans-serif; font-size: 9pt; color: #222; }
  @bottom-center { content: "著作权人：【著作权人法定姓名】"; font-family: "WenQuanYi Micro Hei", sans-serif; font-size: 8pt; color: #444; }
}
* { box-sizing: border-box; }
html { font-family: "WenQuanYi Micro Hei", sans-serif; color: #1c1b22; font-size: 11pt; line-height: 1.7; }
body { margin: 0; }
h1 { font-size: 22pt; line-height: 1.35; margin: 0 0 4mm; }
h2 { font-size: 15pt; line-height: 1.4; margin: 8mm 0 3mm; break-after: avoid; }
h3 { font-size: 12.5pt; margin: 5mm 0 2mm; break-after: avoid; }
p { margin: 0 0 2.5mm; }
ul, ol { margin: 0 0 3mm; padding-left: 6mm; }
li { margin: 0.6mm 0; }
code { font-family: "WenQuanYi Micro Hei Mono", monospace; font-size: 0.92em; background: #f3f0f7; padding: 0 0.8mm; }
pre { font-family: "WenQuanYi Micro Hei Mono", monospace; font-size: 9.5pt; line-height: 1.45; background: #f6f4f8; padding: 3mm 3.5mm; white-space: pre-wrap; break-inside: avoid; }
pre code { background: transparent; padding: 0; }
img { display: block; max-width: 100%; max-height: 155mm; width: auto; height: auto; margin: 2mm auto 1mm; border: 0.2mm solid #ddd; break-inside: avoid; }
p.caption { font-size: 9.5pt; color: #333; text-align: center; margin: 0 0 4mm; }
a { color: #3d2f66; }
.cover { break-after: page; page-break-after: always; padding-top: 12mm; }
"""


def manual_html(blocks: list[dict]) -> str:
    parts = ['<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">',
             f"<title>{escape_html(HEADER)} 用户手册</title><style>{MANUAL_CSS}</style></head><body>"]
    cover: list[str] = []
    body: list[str] = []
    target = cover
    pending_caption = False
    for block in blocks:
        kind = block["type"]
        if kind == "heading" and block["level"] == 2 and target is cover:
            parts.append('<div class="cover">' + "".join(cover) + "</div>")
            target = body
        if kind == "heading":
            level = min(block["level"], 3)
            target.append(f"<h{level}>{inline_html(block['text'])}</h{level}>")
            pending_caption = False
        elif kind == "p":
            css = ' class="caption"' if pending_caption or block["text"].startswith("图 ") else ""
            target.append(f"<p{css}>{inline_html(block['text'])}</p>")
            pending_caption = False
        elif kind == "list":
            items = "".join(f"<li>{inline_html(item)}</li>" for item in block["items"])
            target.append(f"<ul>{items}</ul>")
            pending_caption = False
        elif kind == "olist":
            items = "".join(f"<li>{inline_html(item)}</li>" for item in block["items"])
            target.append(f"<ol>{items}</ol>")
            pending_caption = False
        elif kind == "code":
            target.append(f"<pre><code>{escape_html(block['text'])}</code></pre>")
            pending_caption = False
        elif kind == "image":
            src = (OUT / block["src"]).resolve()
            if not src.is_file():
                sys.exit(f"手册引用的截图不存在：{block['src']}")
            target.append(f'<img src="{src.as_uri()}" alt="{escape_html(block["alt"])}">')
            pending_caption = True
    if target is cover:
        parts.append('<div class="cover">' + "".join(cover) + "</div>")
    else:
        parts.append("".join(body))
    parts.append("</body></html>")
    return "".join(parts)


def xml_text(text: str) -> str:
    return (text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;"))


def docx_runs(text: str, mono: bool = False) -> str:
    runs: list[str] = []
    cursor = 0
    for match in INLINE.finditer(text):
        if match.start() > cursor:
            runs.append(docx_run(text[cursor:match.start()], mono=mono))
        token = match.group(0)
        if token.startswith("**"):
            runs.append(docx_run(token[2:-2], bold=True))
        elif token.startswith("`"):
            runs.append(docx_run(token[1:-1], mono=True))
        else:
            label, _url = token[1:-1].split("](", 1)
            runs.append(docx_run(label))
        cursor = match.end()
    if cursor < len(text):
        runs.append(docx_run(text[cursor:], mono=mono))
    return "".join(runs) or docx_run("")


def docx_run(text: str, bold: bool = False, mono: bool = False) -> str:
    props = []
    if bold:
        props.append("<w:b/>")
    if mono:
        props.append('<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:eastAsia="WenQuanYi Micro Hei Mono"/>')
        props.append('<w:sz w:val="18"/>')
    prop_xml = f"<w:rPr>{''.join(props)}</w:rPr>" if props else ""
    space = ' xml:space="preserve"' if text[:1].isspace() or text[-1:].isspace() else ""
    return f"<w:r>{prop_xml}<w:t{space}>{xml_text(text)}</w:t></w:r>"


def paragraph(style: str, inner: str, extra: str = "") -> str:
    return f'<w:p><w:pPr><w:pStyle w:val="{style}"/>{extra}</w:pPr>{inner}</w:p>'


def png_size(path: Path) -> tuple[int, int]:
    data = path.read_bytes()
    if data[12:16] != b"IHDR":
        sys.exit(f"不是 PNG：{path}")
    return struct.unpack(">II", data[16:24])


def docx_image(rel_id: str, path: Path, doc_pr: int) -> str:
    width, height = png_size(path)
    max_cx = 5_900_000
    max_cy = 7_200_000
    cx = max_cx
    cy = int(cx * height / width)
    if cy > max_cy:
        cy = max_cy
        cx = int(cy * width / height)
    return f"""<w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:drawing>
      <wp:inline distT="0" distB="0" distL="0" distR="0">
        <wp:extent cx="{cx}" cy="{cy}"/>
        <wp:effectExtent l="0" t="0" r="0" b="0"/>
        <wp:docPr id="{doc_pr}" name="图{doc_pr}"/>
        <wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" noChangeAspect="1"/></wp:cNvGraphicFramePr>
        <a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
          <a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">
            <pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">
              <pic:nvPicPr><pic:cNvPr id="{doc_pr}" name="图{doc_pr}"/><pic:cNvPicPr/></pic:nvPicPr>
              <pic:blipFill><a:blip r:embed="{rel_id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>
              <pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="{cx}" cy="{cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>
            </pic:pic>
          </a:graphicData>
        </a:graphic>
      </wp:inline>
    </w:drawing></w:r></w:p>"""


def build_docx(blocks: list[dict], dest: Path) -> None:
    body: list[str] = []
    images: list[tuple[str, Path]] = []
    doc_pr = 1
    for block in blocks:
        kind = block["type"]
        if kind == "heading":
            style = {1: "Heading1", 2: "Heading2", 3: "Heading3"}.get(block["level"], "Heading3")
            body.append(paragraph(style, docx_runs(block["text"])))
        elif kind == "p":
            style = "Caption" if block["text"].startswith("图 ") else "Normal"
            body.append(paragraph(style, docx_runs(block["text"])))
        elif kind == "list":
            for item in block["items"]:
                body.append(paragraph("List", docx_runs("• " + item)))
        elif kind == "olist":
            for number, item in enumerate(block["items"], start=1):
                body.append(paragraph("List", docx_runs(f"{number}. {item}")))
        elif kind == "code":
            for line in block["text"].split("\n"):
                body.append(paragraph("Code", docx_run(line if line else " ", mono=True)))
        elif kind == "image":
            src = (OUT / block["src"]).resolve()
            rel_id = f"rIdImg{len(images) + 1}"
            images.append((rel_id, src))
            body.append(docx_image(rel_id, src, doc_pr))
            doc_pr += 1
    body.append(
        "<w:sectPr>"
        '<w:headerReference w:type="default" r:id="rIdHeader"/>'
        '<w:footerReference w:type="default" r:id="rIdFooter"/>'
        '<w:pgSz w:w="11906" w:h="16838"/>'
        '<w:pgMar w:top="1134" w:right="1020" w:bottom="1020" w:left="1134" w:header="680" w:footer="680"/>'
        "</w:sectPr>"
    )
    document = f"""<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
 xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"
 xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"
 xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
 xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">
<w:body>{''.join(body)}</w:body></w:document>"""
    styles = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/>
    <w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="WenQuanYi Micro Hei"/><w:sz w:val="22"/></w:rPr>
    <w:pPr><w:spacing w:after="80" w:line="360" w:lineRule="auto"/></w:pPr></w:style>
  <w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:uiPriority w:val="9"/><w:qFormat/>
    <w:pPr><w:outlineLvl w:val="0"/><w:spacing w:before="200" w:after="120"/></w:pPr>
    <w:rPr><w:b/><w:sz w:val="36"/></w:rPr></w:style>
  <w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:uiPriority w:val="9"/><w:qFormat/>
    <w:pPr><w:outlineLvl w:val="1"/><w:spacing w:before="280" w:after="80"/></w:pPr>
    <w:rPr><w:b/><w:sz w:val="28"/></w:rPr></w:style>
  <w:style w:type="paragraph" w:styleId="Heading3"><w:name w:val="heading 3"/><w:basedOn w:val="Normal"/><w:uiPriority w:val="9"/><w:qFormat/>
    <w:pPr><w:outlineLvl w:val="2"/><w:spacing w:before="200" w:after="60"/></w:pPr>
    <w:rPr><w:b/><w:sz w:val="24"/></w:rPr></w:style>
  <w:style w:type="paragraph" w:styleId="Caption"><w:name w:val="Caption"/><w:basedOn w:val="Normal"/>
    <w:pPr><w:jc w:val="center"/><w:spacing w:after="160"/></w:pPr>
    <w:rPr><w:sz w:val="18"/><w:color w:val="333333"/></w:rPr></w:style>
  <w:style w:type="paragraph" w:styleId="List"><w:name w:val="List"/><w:basedOn w:val="Normal"/>
    <w:pPr><w:ind w:left="420"/></w:pPr></w:style>
  <w:style w:type="paragraph" w:styleId="Code"><w:name w:val="Code"/><w:basedOn w:val="Normal"/>
    <w:pPr><w:spacing w:after="0" w:line="276" w:lineRule="auto"/><w:shd w:val="clear" w:fill="F6F4F8"/></w:pPr></w:style>
</w:styles>"""
    header = f"""<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:p><w:pPr><w:jc w:val="both"/></w:pPr>
{docx_run(HEADER)}<w:r><w:t xml:space="preserve">    </w:t></w:r>{docx_run("用户手册")}</w:p></w:hdr>"""
    footer = f"""<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:p><w:pPr><w:jc w:val="center"/></w:pPr>
{docx_run("著作权人：" + OWNER + "    第 ")}
<w:r><w:fldChar w:fldCharType="begin"/></w:r>
<w:r><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r>
<w:r><w:fldChar w:fldCharType="end"/></w:r>
{docx_run(" 页")}</w:p></w:ftr>"""
    rels = ["""<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rIdHeader" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header.xml"/>
  <Relationship Id="rIdFooter" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer.xml"/>"""]
    for rel_id, _path in images:
        rels.append(
            f'  <Relationship Id="{rel_id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/{rel_id}.png"/>'
        )
    rels.append("</Relationships>")
    content_types = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Default Extension="png" ContentType="image/png"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
  <Override PartName="/word/header.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>
  <Override PartName="/word/footer.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>
</Types>"""
    package_rels = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>"""
    dest.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(dest, "w", compression=zipfile.ZIP_DEFLATED) as archive:
        archive.writestr("[Content_Types].xml", content_types)
        archive.writestr("_rels/.rels", package_rels)
        archive.writestr("word/document.xml", document)
        archive.writestr("word/styles.xml", styles)
        archive.writestr("word/header.xml", header)
        archive.writestr("word/footer.xml", footer)
        archive.writestr("word/_rels/document.xml.rels", "\n".join(rels))
        for rel_id, path in images:
            archive.write(path, f"word/media/{rel_id}.png")


def replace_block(path: Path, start: str, end: str, content: str) -> None:
    text = path.read_text(encoding="utf-8") if path.exists() else ""
    block = f"{start}\n{content.rstrip()}\n{end}"
    pattern = re.compile(re.escape(start) + r".*?" + re.escape(end), re.S)
    if pattern.search(text):
        text = pattern.sub(block, text, count=1)
    else:
        text = text.rstrip() + "\n\n" + block + "\n"
    path.write_text(text, encoding="utf-8")


def main() -> None:
    rows, raw_counts = load_listing()
    pages = paginate(rows)
    selected = submission_indexes(len(pages))
    located = file_pages(pages)
    chosen_set = {index + 1 for index in selected}
    missing = []
    for rel in MUST_APPEAR:
        if not any(number in chosen_set for number in located[rel]):
            missing.append(rel)
    if missing:
        sys.exit("下列文件整段落在未提交的中间页，请调整 SOURCE_FILES 顺序：\n" + "\n".join(missing))

    txt_path = OUT / "源代码鉴别材料.txt"
    pdf_path = OUT / "源代码鉴别材料.pdf"
    note_path = OUT / "源代码页数说明.md"
    manual_pdf = OUT / "用户手册.pdf"
    manual_docx = OUT / "用户手册.docx"
    txt_path.write_text(source_text(pages, selected), encoding="utf-8")

    chrome = find_chrome()
    build_dir = OUT / ".build"
    build_dir.mkdir(exist_ok=True)
    source_html_path = build_dir / "source.html"
    source_html_path.write_text(source_html(pages, selected), encoding="utf-8")
    print_pdf(chrome, source_html_path, pdf_path)
    source_pages = pdf_page_count(pdf_path)
    if source_pages != len(selected):
        sys.exit(f"源代码 PDF 页数为 {source_pages}，与应提交的 {len(selected)} 页不一致。")
    text_pages = txt_path.read_text(encoding="utf-8").count("\f") + 1
    if text_pages != len(selected):
        sys.exit(f"源代码文本页数为 {text_pages}，与应提交的 {len(selected)} 页不一致。")

    if not MANUAL_MD.is_file():
        sys.exit(f"缺少 {MANUAL_MD}")
    blocks = parse_markdown(MANUAL_MD.read_text(encoding="utf-8"))
    manual_html_path = build_dir / "manual.html"
    manual_html_path.write_text(manual_html(blocks), encoding="utf-8")
    print_pdf(chrome, manual_html_path, manual_pdf)
    manual_pages = pdf_page_count(manual_pdf)
    build_docx(blocks, manual_docx)
    note_path.write_text(page_note(pages, raw_counts, selected, manual_pages), encoding="utf-8")

    raw_total = sum(raw_counts.values())
    total = len(pages)
    summary = (
        f"- 原创源程序物理行数：{raw_total}\n"
        f"- 源程序全本页数：{total}（每页 {LINES_PER_PAGE} 行，末页 {len(pages[-1])} 行）\n"
        f"- 源代码鉴别材料提交页数：{len(selected)}"
        + (f"（第 1–30 页和第 {total - 29}–{total} 页）" if total > 60 else "（不足 60 页，提交全部）")
        + f"\n- 用户手册 PDF 页数：{manual_pages}"
        + ("（不足 60 页，文档鉴别材料提交全文）" if manual_pages <= 60 else "")
    )
    replace_block(FORM_MD, "<!-- GENERATED-COUNTS:START -->", "<!-- GENERATED-COUNTS:END -->", summary)
    replace_block(README_MD, "<!-- GENERATED-COUNTS:START -->", "<!-- GENERATED-COUNTS:END -->", summary)
    print(summary)
    print(f"已写入 {txt_path.relative_to(ROOT)}")
    print(f"已写入 {pdf_path.relative_to(ROOT)}")
    print(f"已写入 {note_path.relative_to(ROOT)}")
    print(f"已写入 {manual_pdf.relative_to(ROOT)}")
    print(f"已写入 {manual_docx.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
