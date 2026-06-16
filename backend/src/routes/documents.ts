import fs from 'fs';
import { FastifyInstance } from 'fastify';
import { authenticate } from '../middleware/authenticate.js';
import {
  deleteDocument,
  getDocumentById,
  getDocumentsByUser,
  renderDocumentAsHtml,
  uploadDocument,
} from '../services/document.service.js';

export async function documentRoutes(fastify: FastifyInstance): Promise<void> {
  fastify.post('/api/documents/upload', { preHandler: [authenticate] }, async (req, reply) => {
    const data = await req.file();
    if (!data) return reply.code(400).send({ error: 'No file uploaded' });
    const buf = await data.toBuffer();
    try {
      const doc = await uploadDocument(buf, data.filename || 'upload', data.mimetype, req.user.sub);
      const { content: _, file_path: __, ...meta } = doc;
      return reply.code(201).send(meta);
    } catch (err) {
      return reply.code(422).send({ error: err instanceof Error ? err.message : 'Parse failed' });
    }
  });

  fastify.get('/api/documents', { preHandler: [authenticate] }, async (req, reply) => {
    return reply.send(getDocumentsByUser(req.user.sub));
  });

  fastify.get('/api/documents/:id', { preHandler: [authenticate] }, async (req, reply) => {
    const doc = getDocumentById((req.params as { id: string }).id);
    if (!doc) return reply.code(404).send({ error: 'Not found' });
    const { file_path: _, ...rest } = doc;
    return reply.send(rest);
  });

  // Serve original file from disk — browser renders PDF natively
  fastify.get('/api/documents/:id/raw', { preHandler: [authenticate] }, async (req, reply) => {
    const doc = getDocumentById((req.params as { id: string }).id);
    if (!doc) return reply.code(404).send({ error: 'Not found' });
    if (!doc.file_path || !fs.existsSync(doc.file_path)) {
      // Fallback: return extracted text for old documents without a stored file
      return reply
        .header('Content-Type', 'text/plain; charset=utf-8')
        .header('Content-Disposition', `inline; filename="${doc.original_name}"`)
        .send(doc.content);
    }
    return reply
      .header('Content-Type', doc.mime_type)
      .header('Content-Disposition', `inline; filename="${doc.original_name}"`)
      .send(fs.readFileSync(doc.file_path));
  });

  // Serve HTML preview — DOCX→HTML, CSV→table, TXT→pre
  fastify.get('/api/documents/:id/view', { preHandler: [authenticate] }, async (req, reply) => {
    const doc = getDocumentById((req.params as { id: string }).id);
    if (!doc) return reply.code(404).send({ error: 'Not found' });
    const html = await renderDocumentAsHtml(
      doc.file_path ?? '',
      doc.mime_type,
      doc.original_name,
      doc.content
    );
    return reply.header('Content-Type', 'text/html; charset=utf-8').send(html);
  });

  fastify.delete('/api/documents/:id', { preHandler: [authenticate] }, async (req, reply) => {
    const deleted = deleteDocument(
      (req.params as { id: string }).id,
      req.user.sub,
      req.user.role === 'ADMIN'
    );
    if (!deleted) return reply.code(404).send({ error: 'Not found' });
    return reply.code(204).send();
  });
}
