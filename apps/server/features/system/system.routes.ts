import { AppError } from '@komoda/domain/app-error.ts';
import pLimit from 'p-limit';
import { z } from 'zod';
import { getLimitedUses } from '../../ai/person-uses.ts';
import type { AppContext, FeatureModule, Req } from '../../context.ts';
import { getCurrentUserId, OWNER } from '../../current-user.ts';
import { rateLimit } from '../../http/route-options.ts';
import { setIntegrationStatus } from '../../integrations.ts';
import { VERSION } from '../../version.ts';
import { hasGmail } from '../imports/gmail.ts';
import { getWeatherSource } from '../planning/weather-source.ts';
import { hasGoogle, isConnected } from '../session/google.ts';
import { getStorageLimit } from '../session/plan.ts';
import { removeOldCopies } from './backup/database-copies.ts';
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

  app.get('/api/system', async () => {
    const rows = media.getRows();
    const pictures = { n: rows.length, bytes: rows.reduce((sum, row) => sum + row.bytes, 0) };

    return {
      data: {
        version: VERSION,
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
      bodyLimit: MOST_PART_BYTES + MB,
      config: { rateLimit: { max: 10, timeWindow: '5 minutes' } },
    },
    async request =>
      restoreOnce(async () =>
        restoreZip(context, await openZip(await receiveBackup(store, request))),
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

  jobs.schedule(
    HOUR,
    () => {
      if (getCurrentUserId() === OWNER) {
        return removeOldCopies(context);
      }
    },
    20_000,
  );
};

function getLimits(store: AppContext['store']) {
  const limits = getLimitedUses(store);
  const storageMb = getStorageLimit(store);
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

const ROOM_BESIDE_PICTURES = 100 * MB;

function getLargestBackup(store: AppContext['store']) {
  const storageMb = getStorageLimit(store);

  return storageMb === null
    ? LIMITS.zip
    : Math.min(LIMITS.zip, storageMb * 1e6 + ROOM_BESIDE_PICTURES);
}

async function receiveBackup(store: AppContext['store'], request: Req): Promise<Buffer> {
  if (request.raw.destroyed) {
    throw new AppError(400, 'cut_off', 'The upload was cut off. Nothing was changed.');
  }

  const fileSize = Math.min(getLargestBackup(store), MOST_PART_BYTES);
  const upload = await request.file({ limits: { fileSize, files: 1 }, throwFileSizeLimit: false });
  if (!upload) {
    throw new AppError(400, 'no_file', 'Choose a backup first.');
  }

  const file = await upload.toBuffer();

  if (upload.file.truncated) {
    throw new AppError(
      413,
      'too_big',
      'This file is larger than this server accepts. Nothing was changed.',
    );
  }

  return file;
}
