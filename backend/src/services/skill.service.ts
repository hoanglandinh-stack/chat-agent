import AdmZip from 'adm-zip';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { getDb } from '../db/index.js';
import { Skill } from '../types/models.js';
import type { DeriveConfig, TransformConfig } from './export.service.js';

const ManifestSchema = z.object({
  name: z.string().min(1).max(100),
  description: z.string().max(500).default(''),
  version: z.string().default('1.0.0'),
  author: z.string().default(''),
});

export function installSkill(buffer: Buffer): Skill {
  const zip = new AdmZip(buffer);

  const manifestEntry = zip.getEntry('manifest.json');
  if (!manifestEntry) throw new Error('manifest.json is required in the ZIP');

  const manifestJson = JSON.parse(manifestEntry.getData().toString('utf-8'));
  const manifest = ManifestSchema.parse(manifestJson);

  const skillMdEntry = zip.getEntry('skill.md');
  if (!skillMdEntry) throw new Error('skill.md is required in the ZIP');
  const skillMd = skillMdEntry.getData().toString('utf-8');

  const resources: { filename: string; mime_type: string; size: number; data: Buffer }[] = [];
  for (const entry of zip.getEntries()) {
    if (entry.entryName.startsWith('resources/') && !entry.isDirectory) {
      const filename = entry.entryName.replace('resources/', '');
      if (!filename) continue;
      resources.push({
        filename,
        mime_type: guessMime(filename),
        size: entry.header.size,
        data: entry.getData(),
      });
    }
  }

  const db = getDb();
  const now = Date.now();
  const skillId = uuidv4();

  db.transaction(() => {
    db.prepare(
      `INSERT INTO skills (id, name, description, version, author, enabled, skill_md, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?)`
    ).run(skillId, manifest.name, manifest.description, manifest.version, manifest.author, skillMd, now, now);

    for (const r of resources) {
      db.prepare(
        `INSERT INTO skill_resources (id, skill_id, filename, mime_type, size, data) VALUES (?, ?, ?, ?, ?, ?)`
      ).run(uuidv4(), skillId, r.filename, r.mime_type, r.size, r.data);
    }
  })();

  return db.prepare('SELECT * FROM skills WHERE id = ?').get(skillId) as Skill;
}

export interface SkillOutput {
  format: 'xlsx' | 'csv' | 'json' | 'txt' | 'md';
  filename: string;
}

const VALID_OUTPUT_FORMATS = ['xlsx', 'csv', 'json', 'txt', 'md'] as const;

// Đọc khai báo output trong frontmatter của skill.md, ví dụ:
//   ---
//   name: Transaction Pending
//   output: xlsx                 # xlsx | csv | json | txt | md
//   output_filename: ket-qua     # tùy chọn
//   ---
// Trả về null nếu skill không khai báo (hoặc định dạng không hỗ trợ).
export function parseSkillOutput(skillMd: string): SkillOutput | null {
  const fm = skillMd.match(/^---\s*\n([\s\S]*?)\n---/);
  if (!fm) return null;

  let format = '';
  let filename = '';
  for (const line of fm[1].split('\n')) {
    const idx = line.indexOf(':');
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim().toLowerCase();
    const val = line.slice(idx + 1).trim().replace(/^["']|["']$/g, '');
    if (key === 'output' || key === 'output_format') format = val.toLowerCase();
    if (key === 'output_filename' || key === 'output_file') filename = val;
  }

  if (!VALID_OUTPUT_FORMATS.includes(format as SkillOutput['format'])) return null;
  return { format: format as SkillOutput['format'], filename: filename || 'ket-qua' };
}

export type SkillWithOutput = Skill & {
  output_format: string | null;
  output_filename: string | null;
};

export function getSkills(): SkillWithOutput[] {
  const skills = getDb()
    .prepare('SELECT * FROM skills ORDER BY created_at DESC')
    .all() as Skill[];
  return skills.map((s) => {
    const out = parseSkillOutput(s.skill_md);
    return { ...s, output_format: out?.format ?? null, output_filename: out?.filename ?? null };
  });
}

export function getSkillById(id: string): Skill | undefined {
  return getDb().prepare('SELECT * FROM skills WHERE id = ?').get(id) as Skill | undefined;
}

// Đọc cấu hình cột suy ra từ các khối ```derive trong skill.md.
export function parseSkillDerive(skillMd: string): DeriveConfig[] {
  const configs: DeriveConfig[] = [];
  const re = /```derive\s*\n([\s\S]*?)```/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(skillMd)) !== null) {
    try {
      const o = JSON.parse(m[1]);
      if (o && typeof o.source === 'string' && o.columns && typeof o.columns === 'object') {
        configs.push(o as DeriveConfig);
      }
    } catch { /* bỏ qua khối JSON lỗi */ }
  }
  return configs;
}

// Gom cấu hình derive của tất cả skill đang bật.
export function getEnabledDeriveConfigs(): DeriveConfig[] {
  const rows = getDb()
    .prepare('SELECT skill_md FROM skills WHERE enabled = 1')
    .all() as { skill_md: string }[];
  return rows.flatMap((r) => parseSkillDerive(r.skill_md));
}

// Đọc cấu hình xử lý xác định từ các khối ```transform trong skill.md.
export function parseSkillTransform(skillMd: string): TransformConfig[] {
  const configs: TransformConfig[] = [];
  const re = /```transform\s*\n([\s\S]*?)```/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(skillMd)) !== null) {
    try {
      const o = JSON.parse(m[1]);
      if (o && Array.isArray(o.columns) && o.columns.length) configs.push(o as TransformConfig);
    } catch { /* bỏ qua khối JSON lỗi */ }
  }
  return configs;
}

// Gom cấu hình transform của tất cả skill đang bật.
export function getEnabledTransformConfigs(): TransformConfig[] {
  const rows = getDb()
    .prepare('SELECT skill_md FROM skills WHERE enabled = 1')
    .all() as { skill_md: string }[];
  return rows.flatMap((r) => parseSkillTransform(r.skill_md));
}

export function enableSkill(id: string): void {
  getDb().prepare('UPDATE skills SET enabled = 1, updated_at = ? WHERE id = ?').run(Date.now(), id);
}

export function disableSkill(id: string): void {
  getDb().prepare('UPDATE skills SET enabled = 0, updated_at = ? WHERE id = ?').run(Date.now(), id);
}

export function deleteSkill(id: string): void {
  getDb().prepare('DELETE FROM skills WHERE id = ?').run(id);
}

function guessMime(filename: string): string {
  const ext = filename.split('.').pop()?.toLowerCase();
  const map: Record<string, string> = {
    md: 'text/markdown',
    txt: 'text/plain',
    json: 'application/json',
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    pdf: 'application/pdf',
  };
  return map[ext ?? ''] ?? 'application/octet-stream';
}
