import { LIMIT, POWER_LIMIT, operations, parseText, validateGrid } from "../dist/js/math.js";

export const augmentedTarget = "augmented";

export function operationOptions(op, matrix, options) {
  if (op === "cofactor") {
    const clamp = (value, max) => Number.isInteger(value) ? Math.min(max, Math.max(1, value)) : 1;
    return { row: clamp(options?.row, matrix.length), column: clamp(options?.column, matrix[0].length) };
  }
  if (op === "power") {
    const exponent = options?.exponent;
    return { exponent: Number.isInteger(exponent) && Math.abs(exponent) <= POWER_LIMIT ? exponent : 2 };
  }
}

export function editNumberText(value, start, end, key, limit) {
  const deleting = key === "Backspace";
  const from = deleting && start === end ? Math.max(0, start - 1) : start;
  const insert = deleting ? "" : key;
  const next = value.slice(0, from) + insert + value.slice(end);
  return next.length <= limit ? { value: next, caret: from + insert.length } : { value, caret: end };
}

export function parseClipboardMatrix(text) {
  const normalized = text.normalize("NFKC");
  if (!/[\r\n\t,、;│|]|\d[^\S\r\n\t]+[+\-.−–\d]/.test(normalized)) return null;
  return parseText(normalized);
}

export function splitAugmented(matrix) {
  validateGrid(matrix, "增广矩阵", LIMIT + 1);
  if (matrix[0].length < 2) throw Error("增广矩阵至少需要两列。请把常数列 b 放在最后。");
  return { A: matrix.map(row => row.slice(0, -1)), b: matrix.map(row => row.slice(-1)) };
}

function isDraftGrid(value, maxColumns) {
  if (!Array.isArray(value) || !value.length || value.length > LIMIT) return false;
  const columns = value[0]?.length;
  return columns > 0 && columns <= maxColumns && value.every(row =>
    Array.isArray(row) && row.length === columns && row.every(cell => typeof cell === "string" && cell.length <= 40));
}

export function readDraft(raw) {
  try {
    const draft = JSON.parse(raw);
    if (!draft || !Object.hasOwn(operations, draft.op)) return null;
    const { op, active, matrices, calculated } = draft;
    if (!isDraftGrid(matrices?.A, LIMIT) || !isDraftGrid(matrices?.B, LIMIT) ||
        !isDraftGrid(matrices?.b, 1) || matrices.A.length !== matrices.b.length) return null;
    const second = operations[op].second;
    const options = operationOptions(op, matrices.A, draft.options);
    return { op, active: second && second === active ? active : "A", matrices, calculated: calculated === true, ...(options && {options}) };
  } catch {
    return null;
  }
}
