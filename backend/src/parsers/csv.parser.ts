import { parse } from 'csv-parse/sync';

export function parseCsv(buffer: Buffer): string {
  const records = parse(buffer, { columns: true, skip_empty_lines: true, trim: true }) as Record<
    string,
    string
  >[];
  return records
    .map((row) =>
      Object.entries(row)
        .map(([k, v]) => `${k}: ${v}`)
        .join(' | ')
    )
    .join('\n');
}
