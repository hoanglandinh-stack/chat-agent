import { FastifyInstance } from 'fastify';
import { authenticate } from '../middleware/authenticate.js';
import { requireAdmin } from '../middleware/requireAdmin.js';
import {
  deleteSkill,
  disableSkill,
  enableSkill,
  getSkillById,
  getSkills,
  installSkill,
} from '../services/skill.service.js';

export async function skillRoutes(fastify: FastifyInstance): Promise<void> {
  fastify.get('/api/skills', { preHandler: [authenticate] }, async (_req, reply) => {
    return reply.send(getSkills());
  });

  fastify.post(
    '/api/admin/skills/upload',
    { preHandler: [authenticate, requireAdmin] },
    async (req, reply) => {
      const data = await req.file();
      if (!data) return reply.code(400).send({ error: 'No file uploaded' });

      const buf = await data.toBuffer();
      try {
        const skill = installSkill(buf);
        return reply.code(201).send(skill);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Invalid skill package';
        return reply.code(422).send({ error: msg });
      }
    }
  );

  fastify.post(
    '/api/admin/skills/:id/enable',
    { preHandler: [authenticate, requireAdmin] },
    async (req, reply) => {
      const { id } = req.params as { id: string };
      if (!getSkillById(id)) return reply.code(404).send({ error: 'Skill not found' });
      enableSkill(id);
      return reply.send({ success: true });
    }
  );

  fastify.post(
    '/api/admin/skills/:id/disable',
    { preHandler: [authenticate, requireAdmin] },
    async (req, reply) => {
      const { id } = req.params as { id: string };
      if (!getSkillById(id)) return reply.code(404).send({ error: 'Skill not found' });
      disableSkill(id);
      return reply.send({ success: true });
    }
  );

  fastify.delete(
    '/api/admin/skills/:id',
    { preHandler: [authenticate, requireAdmin] },
    async (req, reply) => {
      const { id } = req.params as { id: string };
      if (!getSkillById(id)) return reply.code(404).send({ error: 'Skill not found' });
      deleteSkill(id);
      return reply.code(204).send();
    }
  );
}
