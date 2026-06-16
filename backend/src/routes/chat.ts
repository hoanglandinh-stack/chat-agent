import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { authenticate } from '../middleware/authenticate.js';
import { getSettings } from '../db/index.js';
import {
  autoTitleChat,
  buildContextMessages,
  createChat,
  deleteChat,
  getChatById,
  getChatsByUser,
  getMessages,
  insertMessage,
  renameChat,
} from '../services/chat.service.js';
import { ChatMessage, ContentPart, describeImageWithVisionModel, streamChat, streamChatCompletion } from '../services/llm.service.js';
import {
  applyDerivations,
  applyTransform,
  EXPORT_FILE_TOOL,
  ExportSpec,
  fileNameFor,
  findExportBlock,
  generateExportFile,
  specFromMarkdownTable,
  specFromToolArgs,
  splitRows,
  stripExportBlock,
  stripFencedCode,
} from '../services/export.service.js';
import { getEnabledDeriveConfigs, getEnabledTransformConfigs } from '../services/skill.service.js';
import { getDocumentById, isTabular, readDocumentRows, uploadDocument } from '../services/document.service.js';

// Hợp đồng xuất file — cấm model viết code, buộc trả dữ liệu qua tool/JSON.
const FILE_OUTPUT_CONTRACT =
  'Bạn KHÔNG có môi trường thực thi code và KHÔNG được viết code (Python, pandas, openpyxl, script shell, v.v.) để tạo file dưới bất kỳ hình thức nào. ' +
  'Khi cần xuất kết quả dạng bảng ra file cho người dùng tải về, hãy GỌI tool "export_file" với dữ liệu (rows) — hệ thống sẽ tự dựng file thật và gửi cho người dùng. ' +
  'Nếu không gọi được tool, hãy xuất DUY NHẤT một khối ```json {"format":"csv","filename":"...","data":[{...}]} ở cuối câu trả lời. ' +
  'Tuyệt đối không in code tạo file cho người dùng.';

const VISION_UNSUPPORTED_MARKER = '[[VISION_UNSUPPORTED]]';

function isVisionError(msg: string): boolean {
  const s = msg.toLowerCase();
  return (
    s.includes('image') || s.includes('vision') || s.includes('multimodal') ||
    s.includes('unsupported') || s.includes('does not support') || s.includes('invalid_request')
  );
}

async function stripImagesToText(messages: ChatMessage[], visionModel: string, settings: Record<string, string>): Promise<ChatMessage[]> {
  return Promise.all(
    messages.map(async (m) => {
      if (!Array.isArray(m.content)) return m;
      const textPart = (m.content as ContentPart[]).find((p) => p.type === 'text') as { type: 'text'; text: string } | undefined;
      const imgs = (m.content as ContentPart[]).filter((p) => p.type === 'image_url') as { type: 'image_url'; image_url: { url: string } }[];
      if (!imgs.length) return m;
      const descriptions = await Promise.all(
        imgs.map((p, i) =>
          describeImageWithVisionModel(p.image_url.url, visionModel, settings)
            .then((d) => `[Image ${i + 1} analysis]:\n${d}`)
            .catch((e) => `[Image ${i + 1}: vision error — ${e instanceof Error ? e.message : String(e)}]`)
        )
      );
      const combined = [textPart?.text ?? '', ...descriptions].filter(Boolean).join('\n\n');
      return { ...m, content: combined };
    })
  );
}

// Prepend a hidden system instruction just before the last user message.
// If the model can't see images it must respond with the marker only.
function injectVisionProbe(messages: ChatMessage[]): ChatMessage[] {
  const probe: ChatMessage = {
    role: 'system',
    content: `IMPORTANT SYSTEM INSTRUCTION: The user's message may contain images. If you are unable to see or process those images, respond with ONLY this exact string and absolutely nothing else: ${VISION_UNSUPPORTED_MARKER}`,
  };
  const result = [...messages];
  result.splice(result.length - 1, 0, probe);
  return result;
}

// Stream from main model while buffering the start to detect the unsupported marker.
// Calls onDelta for every chunk that should be forwarded to the client.
// Returns { markerDetected, accumulated } — accumulated is the full content when no marker.
async function runStreamWithMarkerDetection(
  messages: ChatMessage[],
  onDelta: (delta: string) => void,
): Promise<{ markerDetected: boolean; accumulated: string }> {
  let buffer = '';
  let normalMode = false;
  let accumulated = '';

  for await (const delta of streamChat(messages)) {
    if (normalMode) {
      accumulated += delta;
      onDelta(delta);
      continue;
    }

    buffer += delta;
    const trimmed = buffer.trimStart();

    if (VISION_UNSUPPORTED_MARKER.startsWith(trimmed)) {
      if (trimmed.length >= VISION_UNSUPPORTED_MARKER.length) {
        return { markerDetected: true, accumulated: '' };
      }
      continue; // still building up
    }

    if (trimmed.startsWith(VISION_UNSUPPORTED_MARKER)) {
      return { markerDetected: true, accumulated: '' };
    }

    // Not the marker — flush buffer and stream normally from here
    normalMode = true;
    accumulated += buffer;
    onDelta(buffer);
    buffer = '';
  }

  if (buffer) {
    const trimmed = buffer.trim();
    if (trimmed === VISION_UNSUPPORTED_MARKER) {
      return { markerDetected: true, accumulated: '' };
    }
    accumulated += buffer;
    onDelta(buffer);
  }

  return { markerDetected: false, accumulated };
}

const SendMessageBody = z.object({
  content: z.string().min(1),
  documentIds: z.array(z.string()).optional(),
});

const RenameChatBody = z.object({
  title: z.string().min(1).max(200),
});

export async function chatRoutes(fastify: FastifyInstance): Promise<void> {
  fastify.get('/api/chats', { preHandler: [authenticate] }, async (req, reply) => {
    const chats = getChatsByUser(req.user.sub);
    return reply.send(chats);
  });

  fastify.post('/api/chats', { preHandler: [authenticate] }, async (req, reply) => {
    const chat = createChat(req.user.sub);
    return reply.code(201).send(chat);
  });

  fastify.get('/api/chats/:id', { preHandler: [authenticate] }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const chat = getChatById(id, req.user.sub);
    if (!chat) return reply.code(404).send({ error: 'Chat not found' });
    const messages = getMessages(id);
    return reply.send({ ...chat, messages });
  });

  fastify.put('/api/chats/:id', { preHandler: [authenticate] }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = RenameChatBody.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: body.error.issues[0].message });

    const chat = getChatById(id, req.user.sub);
    if (!chat) return reply.code(404).send({ error: 'Chat not found' });

    renameChat(id, req.user.sub, body.data.title);
    return reply.send({ ...chat, title: body.data.title });
  });

  fastify.delete('/api/chats/:id', { preHandler: [authenticate] }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const chat = getChatById(id, req.user.sub);
    if (!chat) return reply.code(404).send({ error: 'Chat not found' });
    deleteChat(id, req.user.sub);
    return reply.code(204).send();
  });

  fastify.post('/api/chats/:id/messages', { preHandler: [authenticate] }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = SendMessageBody.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: body.error.issues[0].message });

    const chat = getChatById(id, req.user.sub);
    if (!chat) return reply.code(404).send({ error: 'Chat not found' });

    const isFirstMessage = getMessages(id).length === 0;
    const contextMessages = buildContextMessages(id, body.data.content, body.data.documentIds);
    insertMessage(id, 'user', body.data.content, body.data.documentIds);

    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });

    let fullContent = '';
    let toolSpec: ExportSpec | null = null;

    try {
      const settings = getSettings();
      const visionModel = settings.vision_model?.trim();
      const hasImages = contextMessages.some((m) => Array.isArray(m.content));

      if (hasImages && visionModel) {
        // Ask main model first; if it responds with the marker it can't see images → fallback
        const probedMessages = injectVisionProbe(contextMessages);
        const { markerDetected, accumulated } = await runStreamWithMarkerDetection(
          probedMessages,
          (delta) => reply.raw.write(`data: ${JSON.stringify({ delta })}\n\n`),
        );

        if (markerDetected) {
          // Main model confirmed no vision support — describe images via vision model then reason
          const textMessages = await stripImagesToText(contextMessages, visionModel, settings);
          for await (const delta of streamChat(textMessages)) {
            fullContent += delta;
            reply.raw.write(`data: ${JSON.stringify({ delta })}\n\n`);
          }
        } else {
          fullContent = accumulated;
        }
      } else if (!hasImages) {
        // Luồng text — bật tool export_file (B) + hợp đồng cấm viết code.
        const toolMessages: ChatMessage[] = [
          { role: 'system', content: FILE_OUTPUT_CONTRACT },
          ...contextMessages,
        ];
        try {
          const { content, toolCalls } = await streamChatCompletion(toolMessages, {
            tools: [EXPORT_FILE_TOOL],
            toolChoice: 'auto',
            onDelta: (delta) => reply.raw.write(`data: ${JSON.stringify({ delta })}\n\n`),
          });
          fullContent = content;
          const call = toolCalls.find((t) => t.name === 'export_file');
          if (call) toolSpec = specFromToolArgs(call.arguments);
        } catch {
          // Provider không hỗ trợ tools → fallback stream thường (không tools).
          fullContent = '';
          for await (const delta of streamChat(contextMessages)) {
            fullContent += delta;
            reply.raw.write(`data: ${JSON.stringify({ delta })}\n\n`);
          }
        }
      } else {
        // Có ảnh nhưng không cấu hình vision model — stream trực tiếp, fallback nếu lỗi vision.
        try {
          for await (const delta of streamChat(contextMessages)) {
            fullContent += delta;
            reply.raw.write(`data: ${JSON.stringify({ delta })}\n\n`);
          }
        } catch (firstErr) {
          const errMsg = firstErr instanceof Error ? firstErr.message : String(firstErr);
          if (isVisionError(errMsg)) {
            const textOnly = contextMessages.map((m) =>
              Array.isArray(m.content)
                ? { ...m, content: (m.content as ContentPart[]).find((p) => p.type === 'text') as unknown as string ?? '' }
                : m
            );
            for await (const delta of streamChat(textOnly)) {
              fullContent += delta;
              reply.raw.write(`data: ${JSON.stringify({ delta })}\n\n`);
            }
          } else {
            throw firstErr;
          }
        }
      }

      // Xác định dữ liệu xuất file theo thứ tự tin cậy: tool call → khối JSON → bảng Markdown.
      let assistantContent = fullContent;
      let generatedDocIds: string[] | undefined;
      try {
        // Ưu tiên xử lý XÁC ĐỊNH: skill khai báo transform + có file bảng đính kèm
        // → dựng kết quả thẳng từ file gốc (đúng dòng/cột, không phụ thuộc model).
        let spec: ExportSpec | null = null;
        let jsonFound: ReturnType<typeof findExportBlock> = null;

        const transformConfigs = getEnabledTransformConfigs();
        if (transformConfigs.length && body.data.documentIds?.length) {
          const srcDoc = body.data.documentIds
            .map((d) => getDocumentById(d))
            .find((d): d is NonNullable<typeof d> => !!d && isTabular(d.mime_type));
          if (srcDoc) {
            const sourceRows = readDocumentRows(srcDoc);
            for (const cfg of transformConfigs) {
              const rows = applyTransform(sourceRows, cfg);
              if (rows.length) {
                spec = {
                  format: (cfg.format ?? 'csv') as ExportSpec['format'],
                  filename: cfg.filename ?? 'ket-qua',
                  rows,
                };
                break;
              }
            }
          }
        }

        // Fallback: dữ liệu do model trả (tool → JSON → bảng Markdown) + tính cột suy ra.
        if (!spec) {
          jsonFound = toolSpec ? null : findExportBlock(fullContent);
          spec = toolSpec ?? jsonFound?.spec ?? specFromMarkdownTable(fullContent);
          if (spec?.rows?.length) {
            const deriveConfigs = getEnabledDeriveConfigs();
            if (deriveConfigs.length) spec.rows = applyDerivations(spec.rows, deriveConfigs);
          }
        }

        if (spec) {
          // Tách thành nhiều file nếu skill khai báo split_by (generic — không gắn với skill nào).
          const splitCfg = transformConfigs.find((c) => c.split_by);
          const splitBy = splitCfg?.split_by;
          const indexCol = splitCfg?.columns?.find((c) => c.index)?.name;
          const groups =
            splitBy && spec.rows?.length
              ? splitRows(spec.rows, splitBy, indexCol)
              : [{ group: '', rows: spec.rows ?? [] }];

          const docNames: string[] = [];
          const docIds: string[] = [];
          for (const g of groups) {
            if (!g.rows.length) continue;
            const fname = splitBy ? fileNameFor(spec.filename, g.group) : spec.filename;
            const { buffer, mime, filename } = generateExportFile({ ...spec, filename: fname, rows: g.rows });
            const doc = await uploadDocument(buffer, filename, mime, req.user.sub);
            docIds.push(doc.id);
            docNames.push(doc.original_name);
            reply.raw.write(
              `data: ${JSON.stringify({ file: { documentId: doc.id, name: doc.original_name, mime: doc.mime_type, size: doc.size } })}\n\n`
            );
          }

          if (docIds.length) {
            generatedDocIds = docIds;
            // Nội dung hiển thị: gỡ khối JSON (nếu có) + gỡ mọi code block để không lộ code.
            let display = jsonFound ? stripExportBlock(fullContent, jsonFound.raw) : fullContent;
            display = stripFencedCode(display);
            const summary =
              docIds.length > 1
                ? `✅ Đã tạo ${docIds.length} file kết quả: ${docNames.join(', ')}. Bấm để tải về.`
                : `✅ Đã tạo file kết quả **${docNames[0]}** (${groups[0]?.rows.length ?? 0} dòng). Bấm để tải về.`;
            assistantContent = display || summary;
            reply.raw.write(`data: ${JSON.stringify({ content: assistantContent })}\n\n`);
          }
        }
      } catch {
        // Lỗi sinh file không được làm hỏng câu trả lời — giữ nguyên nội dung gốc.
      }

      insertMessage(id, 'assistant', assistantContent, generatedDocIds);
      if (isFirstMessage) autoTitleChat(id, req.user.sub, body.data.content);
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'LLM error';
      reply.raw.write(`data: ${JSON.stringify({ error: errMsg })}\n\n`);
    }

    reply.raw.write(`data: [DONE]\n\n`);
    reply.raw.end();
  });
}
