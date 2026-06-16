import fs from 'fs';
import mammoth from 'mammoth';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import { config } from '../config.js';
import { getDb } from '../db/index.js';
import { parseCsv } from '../parsers/csv.parser.js';
import { parseDocx } from '../parsers/docx.parser.js';
import { parsePdf } from '../parsers/pdf.parser.js';
import { parseText } from '../parsers/text.parser.js';
import { parseXlsx, xlsxFileToHtml } from '../parsers/xlsx.parser.js';
import * as XLSX from 'xlsx';
import { Document } from '../types/models.js';

const MAX_CONTENT_LENGTH = 100_000;
const uploadsDir = () => path.join(config.dataDir, 'uploads');

export function resolveType(mimeType: string, filename: string): string {
  if (mimeType && mimeType !== 'application/octet-stream') return mimeType;
  const ext = filename.split('.').pop()?.toLowerCase() ?? '';
  const map: Record<string, string> = {
    pdf:  'application/pdf',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    doc:  'application/msword',
    csv:  'text/csv',
    txt:  'text/plain',
    md:   'text/markdown',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    xls:  'application/vnd.ms-excel',
    jpg:  'image/jpeg',
    jpeg: 'image/jpeg',
    png:  'image/png',
    gif:  'image/gif',
    webp: 'image/webp',
    svg:  'image/svg+xml',
    bmp:  'image/bmp',
  };
  return map[ext] ?? mimeType;
}

export async function parseDocument(buffer: Buffer, mimeType: string, filename = ''): Promise<string> {
  const resolved = resolveType(mimeType, filename);
  let content: string;
  switch (resolved) {
    case 'application/pdf':
      content = await parsePdf(buffer); break;
    case 'application/vnd.openxmlformats-officedocument.wordprocessingml.document':
    case 'application/msword':
      content = await parseDocx(buffer); break;
    case 'text/csv':
    case 'application/csv':
      content = parseCsv(buffer); break;
    case 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':
    case 'application/vnd.ms-excel':
      content = parseXlsx(buffer); break;
    default:
      if (resolved.startsWith('image/')) {
        content = `[Image file: ${filename}]`;
      } else {
        content = parseText(buffer);
      }
  }
  return content.length > MAX_CONTENT_LENGTH
    ? content.slice(0, MAX_CONTENT_LENGTH) + '\n\n(content truncated)'
    : content;
}

export async function renderDocumentAsHtml(filePath: string, mimeType: string, originalName: string, content: string): Promise<string> {
  if (
    mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    mimeType === 'application/msword'
  ) {
    const buf = fs.readFileSync(filePath);
    const result = await mammoth.convertToHtml({ buffer: buf });
    return wrapHtml(result.value, originalName);
  }
  if (mimeType === 'text/csv' || mimeType === 'application/csv') {
    return csvToHtmlTable(content, originalName);
  }
  if (mimeType.startsWith('image/')) {
    const base64 = fs.readFileSync(filePath).toString('base64');
    return wrapHtml(
      `<div style="text-align:center"><img src="data:${mimeType};base64,${base64}" style="max-width:100%;height:auto;border-radius:8px" /></div>`,
      originalName
    );
  }
  if (
    mimeType === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' ||
    mimeType === 'application/vnd.ms-excel'
  ) {
    const sheets = xlsxFileToHtml(filePath);
    const body = sheets
      .map((s) => `<h3 style="margin:16px 0 8px">${escHtml(s.sheetName)}</h3>${s.html}`)
      .join('<br>');
    return wrapHtml(body || '<p>Empty workbook</p>', originalName);
  }
  return wrapHtml(`<pre style="white-space:pre-wrap;word-break:break-word">${escHtml(content)}</pre>`, originalName);
}

export async function uploadDocument(
  buffer: Buffer,
  originalName: string,
  mimeType: string,
  uploadedBy: string
): Promise<Document> {
  const resolvedMime = resolveType(mimeType, originalName);
  const content = await parseDocument(buffer, mimeType, originalName);

  const id = uuidv4();
  const dir = path.join(uploadsDir(), id);
  fs.mkdirSync(dir, { recursive: true });
  const filePath = path.join(dir, originalName);
  fs.writeFileSync(filePath, buffer);

  const db = getDb();
  const now = Date.now();
  db.prepare(
    `INSERT INTO documents (id, filename, original_name, mime_type, size, content, file_path, uploaded_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(id, originalName, originalName, resolvedMime, buffer.length, content, filePath, uploadedBy, now);

  return db.prepare('SELECT * FROM documents WHERE id = ?').get(id) as Document;
}

export function getDocumentsByUser(userId: string): Omit<Document, 'content' | 'file_path'>[] {
  return getDb()
    .prepare(
      `SELECT id, filename, original_name, mime_type, size, uploaded_by, created_at
       FROM documents WHERE uploaded_by = ? ORDER BY created_at DESC`
    )
    .all(userId) as Omit<Document, 'content' | 'file_path'>[];
}

export function getDocumentById(id: string): Document | undefined {
  return getDb().prepare('SELECT * FROM documents WHERE id = ?').get(id) as Document | undefined;
}

// Đọc dữ liệu bảng (CSV/XLSX) gốc của document thành mảng object {cột: giá trị}.
// Dùng cho xử lý xác định (transform) — đọc thẳng file gốc, không qua model.
export function isTabular(mimeType: string): boolean {
  return (
    mimeType === 'text/csv' ||
    mimeType === 'application/csv' ||
    mimeType === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' ||
    mimeType === 'application/vnd.ms-excel'
  );
}

export function readDocumentRows(doc: Document): Record<string, unknown>[] {
  if (!doc.file_path || !fs.existsSync(doc.file_path)) return [];
  try {
    const wb = XLSX.readFile(doc.file_path, { raw: false });
    const all: Record<string, unknown>[] = [];
    for (const name of wb.SheetNames) {        // đọc HẾT các sheet (vd: mỗi ngày 1 sheet)
      const ws = wb.Sheets[name];
      if (ws) all.push(...(XLSX.utils.sheet_to_json(ws, { defval: '' }) as Record<string, unknown>[]));
    }
    return all;
  } catch {
    return [];
  }
}

export function deleteDocument(id: string, userId: string, isAdmin: boolean): boolean {
  const doc = getDocumentById(id);
  if (!doc) return false;
  if (!isAdmin && doc.uploaded_by !== userId) return false;
  // Remove file from disk
  if (doc.file_path) {
    try { fs.rmSync(path.dirname(doc.file_path), { recursive: true, force: true }); } catch { /* ignore */ }
  }
  getDb().prepare('DELETE FROM documents WHERE id = ?').run(id);
  return true;
}

// ── HTML helpers ────────────────────────────────────────────────────────────

function escHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function wrapHtml(body: string, title: string): string {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${escHtml(title)}</title>
<style>
  body{font-family:system-ui,sans-serif;line-height:1.6;padding:24px;max-width:860px;margin:0 auto;color:#e2e8f0;background:#1a1b26}
  table{border-collapse:collapse;width:100%;margin-top:12px}
  th{background:#2d3748;color:#a0aec0;font-size:.75rem;text-transform:uppercase;letter-spacing:.05em;padding:8px 12px;text-align:left;border:1px solid #4a5568}
  td{padding:8px 12px;border:1px solid #2d3748;font-size:.875rem}
  tr:nth-child(even) td{background:#252636}
  pre{background:#0d0e17;padding:16px;border-radius:6px;overflow-x:auto;font-size:.875rem}
  img{max-width:100%} h1,h2,h3,h4{color:#a0aec0}
</style></head><body>${body}</body></html>`;
}

function csvToHtmlTable(content: string, title: string): string {
  const lines = content.split('\n').filter(Boolean);
  if (!lines.length) return wrapHtml('<p>Empty CSV</p>', title);
  const headers = lines[0].split(' | ').map((c) => c.split(': ')[0]);
  const rows = lines.map((l) => l.split(' | ').map((c) => c.split(': ').slice(1).join(': ')));
  const thead = `<tr>${headers.map((h) => `<th>${escHtml(h)}</th>`).join('')}</tr>`;
  const tbody = rows.map((r) => `<tr>${r.map((c) => `<td>${escHtml(c)}</td>`).join('')}</tr>`).join('');
  return wrapHtml(`<table><thead>${thead}</thead><tbody>${tbody}</tbody></table>`, title);
}
