import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { getDb, getSettings } from '../db/index.js';
import { authenticate } from '../middleware/authenticate.js';
import { requireAdmin } from '../middleware/requireAdmin.js';

const UpdateSettingsBody = z.object({
  base_url: z.string().url().optional(),
  api_key: z.string().optional(),
  model: z.string().min(1).optional(),
  vision_model: z.string().optional(),
  temperature: z.string().optional(),
  system_prompt: z.string().optional(),
});

export async function settingsRoutes(fastify: FastifyInstance): Promise<void> {
  fastify.get('/api/admin/settings', { preHandler: [authenticate, requireAdmin] }, async (_req, reply) => {
    return reply.send(getSettings());
  });

  fastify.put('/api/admin/settings', { preHandler: [authenticate, requireAdmin] }, async (req, reply) => {
    const body = UpdateSettingsBody.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: body.error.issues[0].message });

    const db = getDb();
    const now = Date.now();
    const stmt = db.prepare('UPDATE settings SET value = ?, updated_at = ? WHERE key = ?');
    const updateMany = db.transaction((updates: Record<string, string>) => {
      for (const [key, value] of Object.entries(updates)) {
        stmt.run(value, now, key);
      }
    });

    const updates = Object.fromEntries(
      Object.entries(body.data).filter(([, v]) => v !== undefined) as [string, string][]
    );
    updateMany(updates);

    return reply.send(getSettings());
  });
}
