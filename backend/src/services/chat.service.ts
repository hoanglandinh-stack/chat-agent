import fs from 'fs';
import { v4 as uuidv4 } from 'uuid';
import { getDb } from '../db/index.js';
import { Chat, Message } from '../types/models.js';
import { ChatMessage, ContentPart } from './llm.service.js';
import { parseSkillOutput, SkillOutput } from './skill.service.js';

// Hướng dẫn model trả kết quả dưới dạng khối JSON để frontend sinh file tải về.
function buildExportProtocol(decls: { name: string; output: SkillOutput }[]): string {
  const list = decls
    .map((d) => `- Skill "${d.name}": định dạng \`${d.output.format}\`, tên file \`${d.output.filename}\`.`)
    .join('\n');
  return `## Quy ước xuất file (Output)
Các skill sau yêu cầu trả kết quả dưới dạng file để người dùng tải về:
${list}

Khi bạn đã có kết quả cuối cùng cho một skill như vậy, hãy trình bày tóm tắt bình thường cho người dùng, RỒI thêm vào CUỐI câu trả lời đúng MỘT khối mã json theo cấu trúc:

\`\`\`json
{ "format": "<định dạng>", "filename": "<tên file>", "data": [ { "Cột A": "...", "Cột B": "..." } ] }
\`\`\`

Quy tắc:
- Định dạng bảng (xlsx, csv): trường "data" là MẢNG các object, mỗi object là một dòng, key là tên cột.
- Định dạng văn bản (txt, md, json): dùng trường "content" là chuỗi nội dung file thay cho "data".
- Dùng đúng "format" và "filename" mà skill yêu cầu ở trên.
- Chỉ thêm khối json này khi thực sự có kết quả để xuất; nếu không có thì bỏ qua.`;
}

export function createChat(userId: string, title = 'New Chat'): Chat {
  const db = getDb();
  const now = Date.now();
  const id = uuidv4();
  db.prepare(
    `INSERT INTO chats (id, user_id, title, created_at, updated_at) VALUES (?, ?, ?, ?, ?)`
  ).run(id, userId, title, now, now);
  return db.prepare('SELECT * FROM chats WHERE id = ?').get(id) as Chat;
}

export function getChatsByUser(userId: string): Chat[] {
  return getDb()
    .prepare('SELECT * FROM chats WHERE user_id = ? ORDER BY updated_at DESC')
    .all(userId) as Chat[];
}

export function getChatById(id: string, userId: string): Chat | undefined {
  return getDb()
    .prepare('SELECT * FROM chats WHERE id = ? AND user_id = ?')
    .get(id, userId) as Chat | undefined;
}

export function renameChat(id: string, userId: string, title: string): void {
  getDb()
    .prepare('UPDATE chats SET title = ?, updated_at = ? WHERE id = ? AND user_id = ?')
    .run(title, Date.now(), id, userId);
}

export function deleteChat(id: string, userId: string): void {
  getDb().prepare('DELETE FROM chats WHERE id = ? AND user_id = ?').run(id, userId);
}

export function getMessages(chatId: string): Message[] {
  const rows = getDb()
    .prepare('SELECT * FROM messages WHERE chat_id = ? ORDER BY created_at ASC')
    .all(chatId) as (Message & { document_ids: string | null })[];
  return rows.map((r) => ({
    ...r,
    document_ids: r.document_ids ? JSON.parse(r.document_ids) : undefined,
  }));
}

export function insertMessage(
  chatId: string,
  role: 'user' | 'assistant' | 'system',
  content: string,
  documentIds?: string[]
): Message {
  const db = getDb();
  const now = Date.now();
  const id = uuidv4();
  const docIdsJson = documentIds && documentIds.length > 0 ? JSON.stringify(documentIds) : null;
  db.prepare(
    `INSERT INTO messages (id, chat_id, role, content, document_ids, created_at) VALUES (?, ?, ?, ?, ?, ?)`
  ).run(id, chatId, role, content, docIdsJson, now);
  db.prepare('UPDATE chats SET updated_at = ? WHERE id = ?').run(now, chatId);
  return { id, chat_id: chatId, role, content, document_ids: documentIds, created_at: now };
}

export function buildContextMessages(
  chatId: string,
  userContent: string,
  documentIds?: string[]
): ChatMessage[] {
  const db = getDb();

  const history = db
    .prepare(
      `SELECT role, content FROM messages WHERE chat_id = ? ORDER BY created_at ASC LIMIT 40`
    )
    .all(chatId) as ChatMessage[];

  // Skills → prepended to system prompt (always-on instructions)
  const skillBlocks: string[] = [];
  const outputDecls: { name: string; output: SkillOutput }[] = [];
  const skills = db
    .prepare(`SELECT name, skill_md FROM skills WHERE enabled = 1`)
    .all() as { name: string; skill_md: string }[];
  for (const skill of skills) {
    skillBlocks.push(`## Skill: ${skill.name}\n\n${skill.skill_md}`);
    const output = parseSkillOutput(skill.skill_md);
    if (output) outputDecls.push({ name: skill.name, output });
  }
  // Nếu có skill khai báo output → thêm quy ước xuất file để model trả đúng định dạng.
  if (outputDecls.length > 0) {
    skillBlocks.push(buildExportProtocol(outputDecls));
  }

  // Documents — text docs as XML, image docs as image_url content parts
  const textDocBlocks: string[] = [];
  const imageParts: ContentPart[] = [];

  if (documentIds && documentIds.length > 0) {
    const placeholders = documentIds.map(() => '?').join(',');
    const docs = db
      .prepare(
        `SELECT original_name, content, file_path, mime_type FROM documents WHERE id IN (${placeholders})`
      )
      .all(...documentIds) as {
        original_name: string;
        content: string;
        file_path: string | null;
        mime_type: string;
      }[];

    for (const doc of docs) {
      if (doc.mime_type.startsWith('image/') && doc.file_path) {
        try {
          const base64 = fs.readFileSync(doc.file_path).toString('base64');
          imageParts.push({ type: 'image_url', image_url: { url: `data:${doc.mime_type};base64,${base64}`, detail: 'auto' } });
          textDocBlocks.push(`<document name="${doc.original_name}">[Image attached]</document>`);
        } catch {
          textDocBlocks.push(`<document name="${doc.original_name}">[Image: unreadable]</document>`);
        }
      } else {
        textDocBlocks.push(
          `<document name="${doc.original_name}">\n${doc.content.slice(0, 20_000)}\n</document>`
        );
      }
    }
  }

  const messages: ChatMessage[] = [];

  if (skillBlocks.length > 0) {
    messages.push({ role: 'system', content: skillBlocks.join('\n\n---\n\n') });
  }

  messages.push(...history);

  const textContent =
    textDocBlocks.length > 0
      ? `${userContent}\n\n<attached_documents>\n${textDocBlocks.join('\n\n')}\n</attached_documents>`
      : userContent;

  const userMessageContent: string | ContentPart[] =
    imageParts.length > 0
      ? [{ type: 'text', text: textContent }, ...imageParts]
      : textContent;

  messages.push({ role: 'user', content: userMessageContent });

  return messages;
}

export function autoTitleChat(chatId: string, userId: string, firstMessage: string): void {
  const title = firstMessage.slice(0, 60).trim() || 'New Chat';
  renameChat(chatId, userId, title);
}
