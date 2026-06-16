import 'dotenv/config';
import path from 'path';

export const config = {
  port: parseInt(process.env.PORT ?? '3000', 10),
  host: '0.0.0.0',
  jwtSecret: process.env.JWT_SECRET ?? 'change-me-in-production-secret-key',
  dataDir: process.env.DATA_DIR ?? path.join(process.cwd(), 'data'),
  nodeEnv: process.env.NODE_ENV ?? 'development',
};
