import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { authenticate } from '../middleware/authenticate.js';
import { requireAdmin } from '../middleware/requireAdmin.js';
import {
  deleteUser,
  findUserById,
  getAllUsers,
  updateUserRole,
} from '../services/auth.service.js';

const UpdateRoleBody = z.object({
  role: z.enum(['USER', 'ADMIN']),
});

export async function userRoutes(fastify: FastifyInstance): Promise<void> {
  fastify.get('/api/admin/users', { preHandler: [authenticate, requireAdmin] }, async (_req, reply) => {
    return reply.send(getAllUsers());
  });

  fastify.patch(
    '/api/admin/users/:id/role',
    { preHandler: [authenticate, requireAdmin] },
    async (req, reply) => {
      const { id } = req.params as { id: string };
      const body = UpdateRoleBody.safeParse(req.body);
      if (!body.success) return reply.code(400).send({ error: body.error.issues[0].message });

      if (!findUserById(id)) return reply.code(404).send({ error: 'User not found' });
      updateUserRole(id, body.data.role);
      return reply.send({ success: true });
    }
  );

  fastify.delete(
    '/api/admin/users/:id',
    { preHandler: [authenticate, requireAdmin] },
    async (req, reply) => {
      const { id } = req.params as { id: string };
      if (id === req.user.sub) return reply.code(400).send({ error: 'Cannot delete yourself' });
      if (!findUserById(id)) return reply.code(404).send({ error: 'User not found' });
      deleteUser(id);
      return reply.code(204).send();
    }
  );
}
