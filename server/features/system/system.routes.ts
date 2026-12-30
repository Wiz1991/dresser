import { createWriteStream } from 'node:fs';
import { readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import pLimit from 'p-limit';
import { z } from 'zod';
import { AppError } from '../../../domain/app-error.ts';
import { getLimitedUses } from '../../ai/person-uses.ts';
import type { AppContext, FeatureModule, Req } from '../../context.ts';
import { getCurrentUserId, OWNER } from '../../current-user.ts';
import { rateLimit } from '../../http/route-options.ts';
import { setIntegrationStatus } from '../../integrations.ts';
import { PACKAGE_FILE } from '../../paths.ts';
import { getPersonLimit } from '../../server-settings.ts';
import { deleteOldTempFiles, getFreeSpace, getTempFolder } from '../../storage/temp-folder.ts';
import { hasGmail } from '../imports/gmail.ts';
import { getWeatherSource } from '../planning/weather-source.ts';
import { hasGoogle, isConnected } from '../session/google.ts';
import { nightly } from './backup/database-copies.ts';
import { exportZip } from './backup/export.ts';
import { LIMITS } from './backup/limits.ts';
import { openZip } from './backup/read-zip.ts';
import { restoreZip } from './backup/restore.ts';
import { keepPart, MOST_PARTS, openParts, removeParts } from './backup/uploaded-parts.ts';
import { CONNECTION_TESTS, CONNECTIONS } from './connection-tests.ts';

const HOUR = 36e5;
const MB = 2 ** 20;
const MOST_PART_BYTES = 32 * MB;

const Upload = z.string().regex(/^[\w-]{8,40}$/);
const Part = z.object({
  upload: Upload,
  part: z.coerce
    .number()
    .int()
    .min(0)
    .max(MOST_PARTS - 1),
});
const Parts = z.object({ parts: z.number().int().min(1).max(MOST_PARTS) });

export const systemRoutes: FeatureModule = context => {
  const { app, store, jobs, media, log } = context;
  const { files } = media;

  app.get('/api/secrets', async () => ({ data: getConnections(context) }));

  app.post<{ Params: { id: string } }>(
    '/api/integrations/:id/test',
    rateLimit(20),
    async request => {
      const id = z
        .enum(CONNECTIONS, 'There is no connection with that name.')
        .parse(request.params.id);
      const result = await CONNECTION_TESTS[id](context);
      setIntegrationStatus(context, id, result.state, result.detail);
      return { ok: true, rev: store.getRevision(), data: { id, ...result } };
    },
  );

  const version = readVersion();

  app.get('/api/system', async () => {
    const rows = media.getRows();
    const pictures = { n: rows.length, bytes: rows.reduce((sum, row) => sum + row.bytes, 0) };

    return {
      data: {
        version: await version,
        weather: getWeatherSource(),
        url: process.env.DRESSER_URL || null,
        pictures,
        ...getLimits(store),
      },
    };
  });

  app.get('/api/export', async (_request, reply) => {
    const { zip, name } = await exportZip(context);

    return reply
      .header('content-type', 'application/zip')
      .header('content-disposition', `attachment; filename="${name}"`)
      .header('x-accel-buffering', 'no')
      .send(zip);
  });

  const restoring = new Set<string>();
  const inTurn = pLimit(1);

  function requireRestoreAlone() {
    if (restoring.has(getCurrentUserId())) {
      throw new AppError(409, 'busy', 'A restore is already running.');
    }
  }

  async function restoreOnce(restore: () => ReturnType<typeof restoreZip>) {
    requireRestoreAlone();
    const person = getCurrentUserId();
    restoring.add(person);

    try {
      const data = await inTurn(restore);
      app.server.emit('dresser:settings', store.getSettings());
      log.info({ items: data.items, pictures: data.pictures }, 'restored');
      return { ok: true, rev: store.getRevision(), data };
    } finally {
      restoring.delete(person);
    }
  }

  app.post(
    '/api/restore',
    {
      bodyLimit: LIMITS.zip + MB,
      config: { rateLimit: { max: 10, timeWindow: '5 minutes' } },
    },
    async request =>
      restoreOnce(() =>
        getTempFolder(async dir =>
          restoreZip(context, await openZip(await receiveBackup(request, dir))),
        ),
      ),
  );

  app.addContentTypeParser(
    'application/octet-stream',
    { parseAs: 'buffer' },
    (_request, body, done) => done(null, body),
  );

  app.put<{ Params: { upload: string; part: string } }>(
    '/api/restore/:upload/:part',
    { bodyLimit: MOST_PART_BYTES, config: { rateLimit: { max: 1000, timeWindow: '5 minutes' } } },
    async request => {
      const { upload, part } = Part.parse(request.params);
      const data = request.body;
      if (!Buffer.isBuffer(data) || !data.length) {
        throw new AppError(400, 'no_file', 'Choose a backup first.');
      }

      requireRestoreAlone();
      await keepPart(files, upload, part, data);
      return { ok: true, rev: store.getRevision() };
    },
  );

  app.post<{ Params: { upload: string } }>(
    '/api/restore/:upload',
    { config: { rateLimit: { max: 10, timeWindow: '5 minutes' } } },
    async request => {
      const upload = Upload.parse(request.params.upload);
      const { parts } = Parts.parse(request.body);

      return restoreOnce(async () => {
        try {
          return await restoreZip(context, await openParts(files, upload, parts));
        } finally {
          await removeParts(files);
        }
      });
    },
  );

  void deleteOldTempFiles();
  void rm(join(files.root, 'restore-tmp'), { recursive: true, force: true });

  jobs.schedule(
    HOUR,
    () => {
      if (getCurrentUserId() === OWNER) {
        return nightly(context);
      }
    },
    20_000,
  );

  files.start(log);
  app.addHook('onClose', () => files.stop());
};

function getLimits(store: AppContext['store']) {
  const limits = getLimitedUses(store);
  const storageMb = getPersonLimit('storageMb');
  return { ...(limits.uses.length && { limits }), ...(storageMb !== null && { storageMb }) };
}

function getConnections(context: AppContext) {
  const { store, secrets } = context;
  const mail = secrets.json<{ user?: string; host?: string }>('mail');
  const { calendars, ntfy } = store.getSettings();

  return {
    mail: { set: !!mail, user: mail?.user, host: mail?.host },
    google: {
      ready: hasGoogle(),
      mail: hasGmail(context),
      calendar: isConnected(context, 'calendar'),
      user: store.getValue<string>('mail:address') ?? undefined,
    },
    calendar: { set: calendars.length > 0, hosts: calendars.map(getHost) },
    ntfy: { set: !!ntfy, host: ntfy ? getHost(ntfy) : undefined },
  };
}

function getHost(address: string) {
  try {
    return new URL(address).host;
  } catch {
    return '';
  }
}

const readVersion = (): Promise<string> =>
  readFile(PACKAGE_FILE, 'utf8').then(
    text => JSON.parse(text).version,
    () => '',
  );

const ROOM_BESIDE_PICTURES = 100 * MB;

function getLargestBackup() {
  const storageMb = getPersonLimit('storageMb');

  return storageMb === null
    ? LIMITS.zip
    : Math.min(LIMITS.zip, storageMb * 1e6 + ROOM_BESIDE_PICTURES);
}

async function receiveBackup(request: Req, dir: string): Promise<string> {
  const announced = +(request.headers['content-length'] ?? 0);
  if (announced + 16 * MB > (await getFreeSpace())) {
    throw createNoSpaceError();
  }
  if (request.raw.destroyed) {
    throw new AppError(400, 'cut_off', 'The upload was cut off. Nothing was changed.');
  }

  const path = join(dir, 'backup.zip');
  const upload = await request.file({ limits: { fileSize: getLargestBackup(), files: 1 } });
  if (!upload) {
    throw new AppError(400, 'no_file', 'Choose a backup first.');
  }

  await pipeline(upload.file, createWriteStream(path, { mode: 0o600 })).catch(error => {
    throw error?.code === 'ENOSPC' ? createNoSpaceError() : error;
  });

  if (upload.file.truncated) {
    throw new AppError(
      413,
      'too_big',
      'This file is larger than this server accepts. Nothing was changed.',
    );
  }

  return path;
}

const createNoSpaceError = () =>
  new AppError(
    507,
    'no_space',
    'There isn’t enough free space on the server for this file. Nothing was changed.',
  );
