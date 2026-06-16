import { FastifyRequest, FastifyReply } from 'fastify';

export async function requireAdmin(req: FastifyRequest, reply: FastifyReply): Promise<void> {
  if (req.user?.role !== 'ADMIN') {
    reply.code(403).send({ error: 'Forbidden: admin access required' });
  }
}
