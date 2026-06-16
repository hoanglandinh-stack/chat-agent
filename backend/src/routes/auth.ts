import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { authenticate } from '../middleware/authenticate.js';
import {
  countUsers,
  createUser,
  findUserByEmail,
  findUserById,
  hashPassword,
  signToken,
  verifyPassword,
} from '../services/auth.service.js';

const RegisterBody = z.object({
  email: z.string().email(),
  username: z.string().min(2).max(50),
  password: z.string().min(6),
});

const LoginBody = z.object({
  email: z.string().email(),
  password: z.string(),
});

export async function authRoutes(fastify: FastifyInstance): Promise<void> {
  fastify.post('/api/auth/register', async (req, reply) => {
    const body = RegisterBody.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: body.error.issues[0].message });

    const { email, username, password } = body.data;

    if (findUserByEmail(email)) {
      return reply.code(409).send({ error: 'Email already registered' });
    }

    const total = countUsers();
    const role = total === 0 ? 'ADMIN' : 'USER';
    const hash = await hashPassword(password);
    const user = createUser(email, username, hash, role);
    const token = signToken(fastify, user);

    return reply.code(201).send({
      token,
      user: { id: user.id, email: user.email, username: user.username, role: user.role },
    });
  });

  fastify.post('/api/auth/login', async (req, reply) => {
    const body = LoginBody.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: body.error.issues[0].message });

    const { email, password } = body.data;
    const user = findUserByEmail(email);
    if (!user || !(await verifyPassword(password, user.password))) {
      return reply.code(401).send({ error: 'Invalid email or password' });
    }

    const token = signToken(fastify, user);
    return reply.send({
      token,
      user: { id: user.id, email: user.email, username: user.username, role: user.role },
    });
  });

  fastify.get('/api/auth/me', { preHandler: [authenticate] }, async (req, reply) => {
    const user = findUserById(req.user.sub);
    if (!user) return reply.code(404).send({ error: 'User not found' });
    return reply.send({ id: user.id, email: user.email, username: user.username, role: user.role });
  });
}
