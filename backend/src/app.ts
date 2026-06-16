import fastifyCors from '@fastify/cors';
import fastifyJwt from '@fastify/jwt';
import fastifyMultipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import Fastify, { FastifyInstance } from 'fastify';
import path from 'path';
import { fileURLToPath } from 'url';
import { config } from './config.js';
import { getDb } from './db/index.js';
import { authRoutes } from './routes/auth.js';
import { chatRoutes } from './routes/chat.js';
import { documentRoutes } from './routes/documents.js';
import { settingsRoutes } from './routes/settings.js';
import { skillRoutes } from './routes/skills.js';
import { userRoutes } from './routes/users.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export async function buildApp(): Promise<FastifyInstance> {
  const fastify = Fastify({ logger: config.nodeEnv === 'development' });

  // Init DB early
  getDb();

  await fastify.register(fastifyCors, { origin: true });
  await fastify.register(fastifyJwt, {
    secret: config.jwtSecret,
    sign: { expiresIn: '7d' },
  });
  await fastify.register(fastifyMultipart, {
    limits: { fileSize: 50 * 1024 * 1024 }, // 50MB
  });

  // Serve frontend dist in production
  const frontendDist = path.resolve(__dirname, '../../frontend/dist');
  try {
    await fastify.register(fastifyStatic, {
      root: frontendDist,
      prefix: '/',
    });
  } catch {
    // Frontend dist not built yet — skip static serving in dev
  }

  // Health check — no auth, available at both /health and /api/health
  const healthResponse = () => ({ status: 'ok', uptime: Math.floor(process.uptime()) });
  fastify.get('/health', async (_req, reply) => reply.send(healthResponse()));
  fastify.get('/api/health', async (_req, reply) => reply.send(healthResponse()));

  // API routes
  await fastify.register(authRoutes);
  await fastify.register(chatRoutes);
  await fastify.register(skillRoutes);
  await fastify.register(documentRoutes);
  await fastify.register(settingsRoutes);
  await fastify.register(userRoutes);

  // SPA fallback — serve index.html for any non-API route so React Router works
  fastify.setNotFoundHandler(async (req, reply) => {
    if (req.url.startsWith('/api/')) {
      return reply.code(404).send({ error: 'Not found' });
    }
    return reply.sendFile('index.html');
  });

  return fastify;
}
