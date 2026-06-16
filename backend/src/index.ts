import { buildApp } from './app.js';
import { config } from './config.js';

const fastify = await buildApp();

try {
  await fastify.listen({ port: config.port, host: config.host });
  console.log(`Server running at http://${config.host}:${config.port}`);
} catch (err) {
  fastify.log.error(err);
  process.exit(1);
}
