import type { State } from '@komoda/domain/types.ts';
import type { AppContext } from '@komoda/server/context.ts';
import type { ModuleName } from '@komoda/server/features/index.ts';
import type { InjectOptions } from 'fastify';
import { type Cloud, connectCloud } from './cloud.ts';
import { signIn } from './session.ts';

export interface StartOptions {
  modules?: ModuleName[] | 'all';
  sample?: boolean;
  jobs?: boolean;
  cloud?: Cloud;
}

export interface Answer {
  status: number;
  body: any;
  headers: Record<string, unknown>;
}

interface UploadFile {
  name: string;
  type: string;
  data: Buffer;
  field?: string;
}

type Method = NonNullable<InjectOptions['method']>;

export type TestDresser = Awaited<ReturnType<typeof startDresser>>;

export async function startDresser(options: StartOptions = {}) {
  const cloud = options.cloud ?? connectCloud();
  const { buildApp } = await import('@komoda/server/app.ts');
  const { MODULES } = await import('@komoda/server/features/index.ts');
  const names: ModuleName[] = [...new Set<ModuleName>(['core', ...getNames(options.modules)])];

  const server: AppContext = await buildApp({
    storage: cloud.storage,
    quiet: true,
    modules: options.modules === 'all' ? undefined : names.map(name => MODULES[name]),
  });

  const cookie = await signIn(server);

  const call = async (
    method: Method,
    url: string,
    body?: unknown,
    headers: Record<string, string> = {},
  ): Promise<Answer> => {
    const response = await server.app.inject({
      method,
      url,
      headers: { 'x-dresser': '1', cookie, ...headers },
      ...(body !== undefined && { payload: body as InjectOptions['payload'] }),
    });

    const isJson = String(response.headers['content-type']).includes('json');

    return {
      status: response.statusCode,
      body: isJson ? response.json() : response.body,
      headers: response.headers,
    };
  };

  const dresser = {
    server,
    cloud,
    cookie,
    call,
    get: (url: string) => call('GET', url),
    post: (url: string, body?: unknown) => call('POST', url, body),
    patch: (url: string, body: unknown) => call('PATCH', url, body),
    delete: (url: string) => call('DELETE', url),
    state: async (): Promise<State> => (await call('GET', '/api/state')).body,
    item: async (id: string) => {
      const item = (await dresser.state()).items.find(one => one.id === id);
      if (!item) {
        throw new Error(`There is no item ${id}`);
      }

      return item;
    },
    upload: (url: string, files: UploadFile[], fields: Record<string, string> = {}) => {
      const form = multipart(files, fields);
      return call('POST', url, form.body, { 'content-type': form.type });
    },
    jobsDone: () => server.jobs.waitUntilIdle(60_000),
    close: () => server.app.close(),
  };

  if (options.jobs) {
    server.jobs.start();
  }
  if (options.sample) {
    await dresser.post('/api/sample');
  }

  return dresser;
}

const getNames = (modules: StartOptions['modules']) => (Array.isArray(modules) ? modules : []);

export function multipart(files: UploadFile[], fields: Record<string, string> = {}) {
  const boundary = 'dresser-test-boundary';

  const parts: Buffer[] = Object.entries(fields).map(([name, value]) =>
    Buffer.from(
      `--${boundary}\r\ncontent-disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`,
    ),
  );

  for (const file of files) {
    parts.push(
      Buffer.from(
        `--${boundary}\r\ncontent-disposition: form-data; name="${file.field ?? 'file'}"; filename="${file.name}"\r\ncontent-type: ${file.type}\r\n\r\n`,
      ),
      file.data,
      Buffer.from('\r\n'),
    );
  }

  parts.push(Buffer.from(`--${boundary}--\r\n`));
  return { body: Buffer.concat(parts), type: `multipart/form-data; boundary=${boundary}` };
}
