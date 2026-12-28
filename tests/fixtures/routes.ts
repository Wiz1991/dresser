import type { FastifyServerOptions } from 'fastify';

export const routes = new Set<string>();

export function recordRoutes(fastify: typeof import('fastify')) {
  return {
    ...fastify,
    default: (options: FastifyServerOptions) => {
      const app = fastify.default(options);

      app.addHook('onRoute', route => {
        for (const method of [route.method].flat()) {
          if (method !== 'HEAD') {
            routes.add(`${method} ${route.url}`);
          }
        }
      });

      return app;
    },
  };
}
