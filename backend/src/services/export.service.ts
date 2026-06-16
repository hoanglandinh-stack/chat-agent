import * as XLSX from 'xlsx';

export type ExportFormat = 'xlsx' | 'csv' | 'json' | 'txt' | 'md';

export interface ExportSpec {
  format: ExportFormat;
  filename: string;
  rows?: Record<string, unknown>[]; // định dạng bảng
  content?: string;                 // định dạng văn bản
}

const FORMATS: ExportFormat[] = ['xlsx', 'csv', 'json', 'txt', 'md'];

const MIME: Record<ExportFormat, string> = {
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  csv: 'text/csv',
  json: 'application/json',
  txt: 'text/plain',
  md: 'text/markdown',
};

function normalizeFormat(raw: unknown, hasRows: boolean): ExportFormat {
  const f = String(raw ?? '').toLowerCase();
  if (FORMATS.includes(f as ExportFormat)) return f as ExportFormat;
  if (f === 'markdown') return 'md';
  if (f === 'text') return 'txt';
  return hasRows ? 'xlsx' : 'txt';
}

// Tìm khối JSON xuất file trong câu trả lời của model.
// Hỗ trợ:
//   { "format": "csv", "filename": "...", "data": [ ... ] }   (bảng)
//   { "format": "txt", "filename": "...", "content": "..." }  (văn bản)
//   [ ... ]  → mặc định xlsx
// Trả về cả `raw` (chuỗi khối khớp) để có thể gỡ khỏi nội dung hiển thị.
export function findExportBlock(content: string): { spec: ExportSpec; raw: string } | null {
  const objMatch = content.match(/```(?:json)?\s*(\{[\s\S]*?\})\s*```/);
  if (objMatch) {
    try {
      const o = JSON.parse(objMatch[1]) as Record<string, unknown>;
      const rows = (o.data ?? o.rows) as unknown;
      const hasRows = Array.isArray(rows) && rows.length > 0;
      const text = typeof o.content === 'string' ? o.content : undefined;
      if (hasRows || (text && text.trim())) {
        return {
          raw: objMatch[0],
          spec: {
            format: normalizeFormat(o.format, hasRows),
            filename:
              typeof o.filename === 'string' && o.filename.trim() ? o.filename.trim() : 'ket-qua',
            rows: hasRows ? (rows as Record<string, unknown>[]) : undefined,
            content: text,
          },
        };
      }
    } catch { /* ignore */ }
  }

  const arrMatch = content.match(/```(?:json)?\s*(\[[\s\S]*?\])\s*```/);
  if (arrMatch) {
    try {
      const arr = JSON.parse(arrMatch[1]);
      if (Array.isArray(arr) && arr.length > 0) {
        return { raw: arrMatch[0], spec: { format: 'xlsx', filename: 'ket-qua', rows: arr } };
      }
    } catch { /* ignore */ }
  }
  return null;
}

function sanitizeBase(name: string): string {
  const base = name.replace(/\.(xlsx|xls|csv|json|txt|md|markdown)$/i, '');
  return base.replace(/[\\/:*?"<>|]+/g, '_').trim() || 'ket-qua';
}

// Sinh nội dung file thật từ spec. Trả về buffer + mime + tên file đầy đủ.
export function generateExportFile(spec: ExportSpec): { buffer: Buffer; mime: string; filename: string } {
  const base = sanitizeBase(spec.filename);
  const rows = spec.rows ?? [];
  let buffer: Buffer;

  switch (spec.format) {
    case 'csv': {
      const csv = spec.content ?? XLSX.utils.sheet_to_csv(XLSX.utils.json_to_sheet(rows));
      buffer = Buffer.from('﻿' + csv, 'utf-8'); // BOM để Excel mở UTF-8 đúng
      break;
    }
    case 'json':
    case 'txt':
    case 'md': {
      buffer = Buffer.from(spec.content ?? JSON.stringify(rows, null, 2), 'utf-8');
      break;
    }
    default: {
      // xlsx
      const ws = XLSX.utils.json_to_sheet(rows);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Kết quả');
      buffer = XLSX.write(wb, { bookType: 'xlsx', type: 'buffer' }) as Buffer;
    }
  }

  return { buffer, mime: MIME[spec.format], filename: `${base}.${spec.format}` };
}

// Gỡ khối JSON xuất file khỏi nội dung để tin nhắn hiển thị gọn gàng.
export function stripExportBlock(content: string, raw: string): string {
  return content.replace(raw, '').replace(/\n{3,}/g, '\n\n').trim();
}

// Gỡ MỌI khối code có rào ``` (vd: model lỡ in code Python) khỏi nội dung hiển thị.
export function stripFencedCode(content: string): string {
  return content.replace(/```[\s\S]*?```/g, '').replace(/\n{3,}/g, '\n\n').trim();
}

// ── (B) Tool / function calling ───────────────────────────────────────────────
// Tool buộc model trả DỮ LIỆU thay vì viết code. Backend thực thi để dựng file thật.
export const EXPORT_FILE_TOOL = {
  type: 'function' as const,
  function: {
    name: 'export_file',
    description:
      'Tạo file kết quả cho người dùng tải về (CSV/Excel...). BẮT BUỘC gọi tool này khi cần xuất dữ liệu dạng bảng ra file. TUYỆT ĐỐI không tự viết code (Python/pandas/openpyxl) để tạo file — hệ thống sẽ tự dựng file từ dữ liệu bạn cung cấp.',
    parameters: {
      type: 'object',
      properties: {
        format: {
          type: 'string',
          enum: ['csv', 'xlsx', 'json', 'txt', 'md'],
          description: 'Định dạng file theo yêu cầu của skill (mặc định csv).',
        },
        filename: { type: 'string', description: 'Tên file, không cần đuôi mở rộng.' },
        rows: {
          type: 'array',
          description: 'Mảng các dòng. Mỗi phần tử là một object {tên cột: giá trị}; key là tên cột.',
          items: { type: 'object', additionalProperties: true },
        },
      },
      required: ['format', 'filename', 'rows'],
    },
  },
};

// Chuyển chuỗi arguments (JSON) của tool call thành ExportSpec.
export function specFromToolArgs(args: string): ExportSpec | null {
  try {
    const o = JSON.parse(args) as Record<string, unknown>;
    const rows = (o.rows ?? o.data) as unknown;
    if (!Array.isArray(rows) || rows.length === 0) return null;
    return {
      format: normalizeFormat(o.format, true),
      filename:
        typeof o.filename === 'string' && o.filename.trim() ? o.filename.trim() : 'ket-qua',
      rows: rows as Record<string, unknown>[],
    };
  } catch {
    return null;
  }
}

// ── Derived columns ───────────────────────────────────────────────────────────
// Tính các cột SUY RA (vd: Action, Bộ phận) bằng code — không phụ thuộc model.
// Skill khai báo cấu hình này qua khối ```derive trong skill.md.
export interface DeriveConfig {
  source: string;                                   // tên cột nguồn (vd "ReturnCode (BC)")
  columns: Record<string, Record<string, string>>; // { "Action": { "<giá trị nguồn>": "<giá trị>" } }
  default?: Record<string, string>;                 // giá trị khi không khớp map
  order?: string[];                                 // thứ tự + chuẩn hoá tên cột mong muốn
}

function normKey(s: string): string {
  return s.toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '');
}

// Lấy mã trong ngoặc đơn: "X (-9208)" → "-9208".
function extractCode(v: string): string | null {
  const m = v.match(/\(([^)]*)\)/);
  return m ? m[1].trim() : null;
}

// Tìm key thực của row khớp tên mong muốn (linh hoạt: "ReturnCode (BC)" ~ "returncode_bc").
function findRowKey(row: Record<string, unknown>, name: string): string | undefined {
  const target = normKey(name);
  return Object.keys(row).find((k) => normKey(k) === target);
}

export function applyDerivations(
  rows: Record<string, unknown>[],
  configs: DeriveConfig[]
): Record<string, unknown>[] {
  if (!configs.length) return rows;

  return rows.map((orig) => {
    const row: Record<string, unknown> = { ...orig };

    for (const cfg of configs) {
      const srcKey = findRowKey(row, cfg.source);
      const srcVal = srcKey != null ? String(row[srcKey] ?? '') : '';
      const code = extractCode(srcVal);

      for (const [target, mapping] of Object.entries(cfg.columns)) {
        let val: string | undefined = mapping[srcVal]; // khớp chính xác
        if (val == null && code) {
          for (const [k, v] of Object.entries(mapping)) {
            if (extractCode(k) === code) { val = v; break; } // khớp theo mã (-9208...)
          }
        }
        if (val == null && srcVal) {
          const ns = normKey(srcVal);
          for (const [k, v] of Object.entries(mapping)) {
            const nk = normKey(k);
            if (nk && (ns.includes(nk) || nk.includes(ns))) { val = v; break; }
          }
        }
        if (val == null) val = cfg.default?.[target];
        if (val != null) row[target] = val; // luôn ghi đè để đảm bảo đúng
      }
    }

    // Sắp xếp + chuẩn hoá tên cột theo order (nếu có) — đảm bảo MỌI cột đều xuất hiện.
    const order = configs.find((c) => c.order?.length)?.order;
    if (order?.length) {
      const out: Record<string, unknown> = {};
      const used = new Set<string>();
      for (const name of order) {
        const k = findRowKey(row, name);
        if (k != null) { out[name] = row[k]; used.add(k); } // chỉ xếp cột có thật
      }
      for (const k of Object.keys(row)) if (!used.has(k)) out[k] = row[k]; // giữ cột còn lại
      return out;
    }
    return row;
  });
}

// ── Deterministic transform ───────────────────────────────────────────────────
// Xử lý XÁC ĐỊNH ngay trên dữ liệu gốc của file đính kèm: lọc + chọn/đổi tên cột +
// cột suy ra. Không phụ thuộc model — file luôn đúng dòng, đúng cột.
export interface TransformColumn {
  name: string;                                                 // tên cột đầu ra
  from?: string | string[];                                     // cột nguồn (nhiều tên ứng viên)
  index?: boolean;                                              // đánh STT 1..n
  derive?: { from: string | string[]; map: Record<string, string>; default?: string };
}
export interface TransformConfig {
  format?: ExportFormat;
  filename?: string;                                            // hỗ trợ template {group} khi split
  filter?: { column: string | string[]; equals: string };      // chỉ giữ dòng khớp (cột có nhiều tên)
  split_by?: string;                                            // (generic) tách mỗi giá trị cột này thành 1 file
  columns: TransformColumn[];
}

// Tìm key của row khớp MỘT trong các tên ứng viên.
function findRowKeyMulti(row: Record<string, unknown>, names: string | string[]): string | undefined {
  for (const n of Array.isArray(names) ? names : [names]) {
    const k = findRowKey(row, n);
    if (k != null) return k;
  }
  return undefined;
}

// Khớp giá trị nguồn với bảng map: chính xác → theo mã (-9208) → chứa chuỗi.
function resolveMapped(srcVal: string, map: Record<string, string>): string | undefined {
  if (map[srcVal] != null) return map[srcVal];
  const code = extractCode(srcVal);
  if (code) for (const [k, v] of Object.entries(map)) if (extractCode(k) === code) return v;
  if (srcVal) {
    const ns = normKey(srcVal);
    for (const [k, v] of Object.entries(map)) {
      const nk = normKey(k);
      if (nk && (ns.includes(nk) || nk.includes(ns))) return v;
    }
  }
  return undefined;
}

export function applyTransform(
  sourceRows: Record<string, unknown>[],
  cfg: TransformConfig
): Record<string, unknown>[] {
  let rows = sourceRows;
  if (cfg.filter) {
    const want = normKey(cfg.filter.equals);
    rows = rows.filter((r) => {
      const k = findRowKeyMulti(r, cfg.filter!.column);
      return k != null && normKey(String(r[k] ?? '')) === want;
    });
  }
  return rows.map((r, i) => {
    const out: Record<string, unknown> = {};
    for (const col of cfg.columns) {
      if (col.index) { out[col.name] = i + 1; continue; }
      if (col.derive) {
        const k = findRowKeyMulti(r, col.derive.from);
        const sv = k != null ? String(r[k] ?? '') : '';
        out[col.name] = resolveMapped(sv, col.derive.map) ?? col.derive.default ?? '';
        continue;
      }
      if (col.from) {
        const k = findRowKeyMulti(r, col.from);
        out[col.name] = k != null ? r[k] : '';
        continue;
      }
      out[col.name] = '';
    }
    return out;
  });
}

// ── Tách nhiều file (generic) ─────────────────────────────────────────────────
// Gom rows theo giá trị một cột (do skill chỉ định) → nhiều nhóm, mỗi nhóm 1 file.
// indexColumn (nếu có) được đánh lại 1..n trong từng nhóm.
export function splitRows(
  rows: Record<string, unknown>[],
  splitBy: string,
  indexColumn?: string
): { group: string; rows: Record<string, unknown>[] }[] {
  const groups = new Map<string, Record<string, unknown>[]>();
  for (const r of rows) {
    const k = findRowKey(r, splitBy);
    const g = k != null ? String(r[k] ?? '') : '';
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g)!.push(r);
  }
  return [...groups.entries()].map(([group, gr]) => ({
    group,
    rows: indexColumn
      ? gr.map((r, i) => {
          const idxKey = findRowKey(r, indexColumn) ?? indexColumn;
          return { ...r, [idxKey]: i + 1 };
        })
      : gr,
  }));
}

// Sinh tên file cho một nhóm: thay {group} trong template (hoặc nối hậu tố) + làm sạch.
export function fileNameFor(template: string, group: string): string {
  const name = template.includes('{group}')
    ? template.replace('{group}', group)
    : `${template}-${group}`;
  return name.replace(/[\\/:*?"<>|]+/g, '_').trim() || 'ket-qua';
}

// Fallback cuối: trích bảng GFM (markdown) lớn nhất trong nội dung → rows.
export function specFromMarkdownTable(
  content: string,
  format: ExportFormat = 'csv',
  filename = 'ket-qua'
): ExportSpec | null {
  const lines = content.split('\n');
  const tables: string[][] = [];
  let current: string[] = [];
  for (const line of lines) {
    if (/^\s*\|.*\|\s*$/.test(line)) {
      current.push(line.trim());
    } else if (current.length) {
      tables.push(current);
      current = [];
    }
  }
  if (current.length) tables.push(current);

  // Bảng hợp lệ: ≥ 3 dòng (header, separator, ≥1 data) và dòng 2 là separator ---.
  const valid = tables.filter((t) => t.length >= 3 && /^\s*\|[\s:\-|]+\|\s*$/.test(t[1]));
  if (!valid.length) return null;
  const table = valid.sort((a, b) => b.length - a.length)[0]; // nhiều dòng nhất

  const cells = (line: string) =>
    line.replace(/^\s*\|/, '').replace(/\|\s*$/, '').split('|').map((c) => c.trim());
  const headers = cells(table[0]);
  const rows: Record<string, unknown>[] = [];
  for (let i = 2; i < table.length; i++) {
    const vals = cells(table[i]);
    const row: Record<string, unknown> = {};
    headers.forEach((h, idx) => { row[h || `Cột ${idx + 1}`] = vals[idx] ?? ''; });
    rows.push(row);
  }
  if (!rows.length) return null;
  return { format, filename, rows };
}
