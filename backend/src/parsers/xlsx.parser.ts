import { createRequire } from 'module';

const require = createRequire(import.meta.url);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const XLSX = require('xlsx') as typeof import('xlsx');

export function parseXlsx(buffer: Buffer): string {
  const wb = XLSX.read(buffer, { type: 'buffer' });
  const parts: string[] = [];
  for (const sheetName of wb.SheetNames) {
    const ws = wb.Sheets[sheetName];
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: '' });
    if (!rows.length) continue;
    parts.push(`## Sheet: ${sheetName}`);
    for (const row of rows) {
      const line = Object.entries(row)
        .map(([k, v]) => `${k}: ${v}`)
        .join(' | ');
      parts.push(line);
    }
  }
  return parts.join('\n');
}

export function xlsxFileToHtml(filePath: string): { sheetName: string; html: string }[] {
  const wb = XLSX.readFile(filePath);
  return wb.SheetNames.map((sheetName) => {
    const ws = wb.Sheets[sheetName];
    const rows = XLSX.utils.sheet_to_json<string[]>(ws, { header: 1, defval: '' }) as string[][];
    if (!rows.length) return { sheetName, html: '<p>Empty sheet</p>' };
    const [head, ...body] = rows;
    const thead = `<tr>${head.map((h) => `<th>${esc(String(h))}</th>`).join('')}</tr>`;
    const tbody = body
      .map((r) => `<tr>${head.map((_, i) => `<td>${esc(String(r[i] ?? ''))}</td>`).join('')}</tr>`)
      .join('');
    return { sheetName, html: `<table><thead>${thead}</thead><tbody>${tbody}</tbody></table>` };
  });
}

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
