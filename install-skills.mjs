/**
 * Đóng gói và cài đặt tất cả skills từ greennode-agentbase-skills vào platform.
 *
 * Cách dùng:
 *   node install-skills.mjs --url http://localhost:3000 --email admin@example.com --password yourpassword
 */

import AdmZip from 'adm-zip';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Parse CLI args
const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, val, i, arr) => {
    if (val.startsWith('--')) acc.push([val.slice(2), arr[i + 1]]);
    return acc;
  }, [])
);

const BASE_URL = args.url || 'http://localhost:3000';
const EMAIL = args.email;
const PASSWORD = args.password;

const SKILLS_DIR = path.join(__dirname, 'greennode-agentbase-skills', '.claude', 'skills');

// Extract frontmatter from SKILL.md
function parseFrontmatter(content) {
  const match = content.match(/^---\n([\s\S]*?)\n---/);
  if (!match) return { name: '', description: '' };
  const fm = {};
  for (const line of match[1].split('\n')) {
    const idx = line.indexOf(':');
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim();
    const val = line.slice(idx + 1).trim().replace(/^"(.*)"$/, '$1');
    fm[key] = val;
  }
  return fm;
}

function buildSkillZip(skillDir) {
  const skillMdPath = path.join(skillDir, 'SKILL.md');
  if (!fs.existsSync(skillMdPath)) return null;

  const skillMdContent = fs.readFileSync(skillMdPath, 'utf-8');
  const fm = parseFrontmatter(skillMdContent);

  const manifest = {
    name: fm.name || path.basename(skillDir),
    description: (fm.description || '').slice(0, 500),
    version: '1.0.0',
    author: 'GreenNode',
  };

  const zip = new AdmZip();
  zip.addFile('manifest.json', Buffer.from(JSON.stringify(manifest, null, 2), 'utf-8'));
  zip.addFile('skill.md', Buffer.from(skillMdContent, 'utf-8'));

  // Add references as resources/
  const refsDir = path.join(skillDir, 'references');
  if (fs.existsSync(refsDir)) {
    for (const file of fs.readdirSync(refsDir)) {
      const filePath = path.join(refsDir, file);
      if (fs.statSync(filePath).isFile()) {
        zip.addFile(`resources/${file}`, fs.readFileSync(filePath));
      }
    }
  }

  return { zip, manifest };
}

async function login() {
  const res = await fetch(`${BASE_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(`Login failed: ${err.error || res.status}`);
  }
  const { token } = await res.json();
  return token;
}

async function uploadSkill(token, zipBuffer, name) {
  const formData = new FormData();
  formData.append('file', new Blob([zipBuffer], { type: 'application/zip' }), `${name}.zip`);

  const res = await fetch(`${BASE_URL}/api/admin/skills/upload`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: formData,
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `HTTP ${res.status}`);
  }
  return res.json();
}

async function main() {
  if (!EMAIL || !PASSWORD) {
    console.error('Usage: node install-skills.mjs --url http://localhost:3000 --email admin@example.com --password yourpassword');
    process.exit(1);
  }

  const skillDirs = fs.readdirSync(SKILLS_DIR)
    .map((d) => path.join(SKILLS_DIR, d))
    .filter((d) => fs.statSync(d).isDirectory() && fs.existsSync(path.join(d, 'SKILL.md')));

  console.log(`Found ${skillDirs.length} skills\n`);

  console.log('Logging in...');
  const token = await login();
  console.log('Login OK\n');

  let ok = 0, fail = 0;

  for (const skillDir of skillDirs) {
    const result = buildSkillZip(skillDir);
    if (!result) continue;
    const { zip, manifest } = result;

    process.stdout.write(`Installing "${manifest.name}"... `);
    try {
      await uploadSkill(token, zip.toBuffer(), manifest.name);
      console.log('OK');
      ok++;
    } catch (err) {
      console.log(`FAILED — ${err.message}`);
      fail++;
    }
  }

  console.log(`\nDone: ${ok} installed, ${fail} failed`);
}

main().catch((err) => { console.error(err.message); process.exit(1); });
