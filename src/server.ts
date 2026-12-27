import { createApp } from './app';
import { env } from './config/env';
import { prisma } from './config/prisma';

const app = createApp({
  prisma,
  clockSkewMinutes: env.clockSkewMinutes,
  corsOrigins: env.corsOrigins,
});

const server = app.listen(env.port, () => {
  console.info(`Shipment Event Tracker API listening on http://localhost:${env.port}`);
  console.info(`Swagger UI available at http://localhost:${env.port}/docs`);
});

const shutdown = (signal: string): void => {
  console.info(`Received ${signal}. Shutting down gracefully...`);
  server.close(() => {
    prisma
      .$disconnect()
      .then(() => {
        process.exit(0);
      })
      .catch((error: unknown) => {
        console.error('Error disconnecting Prisma client:', error);
        process.exit(1);
      });
  });
};

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
