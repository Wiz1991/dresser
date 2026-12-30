import { z } from 'zod';
import { AppError } from '../../../domain/app-error.ts';
import type { FeatureModule } from '../../context.ts';
import { rateLimit } from '../../http/route-options.ts';
import { MEGABYTE, readUpload } from '../../http/upload.ts';
import { hasReadingVoice } from './reading-voice/model.ts';
import { readOut, startReadingVoice } from './reading-voice.ts';
import { transcribeSpeech } from './voice.ts';

const MOST = 5 * MEGABYTE;

const Sentence = z.object({
  text: z.string().trim().min(1).max(600),
  language: z.string().max(20).default('en'),
});

export const voiceRoutes: FeatureModule = context => {
  context.app.post('/api/voice', rateLimit(30), async req => {
    const f = req.isMultipart()
      ? await req.file({ limits: { fileSize: MOST, files: 1 } })
      : undefined;
    if (!f) {
      throw new AppError(400, 'no_file', 'Nothing was recorded.');
    }

    startReadingVoice();
    const sound = await readUpload(f, MOST);

    const languages = (req.headers['accept-language'] ?? '')
      .split(',')
      .map(one => one.split(';')[0].trim())
      .filter(tag => /^[a-z]{2,3}(-|$)/i.test(tag));

    return { data: await transcribeSpeech(context, sound, languages) };
  });

  context.app.post('/api/say', rateLimit(120), async (request, reply) => {
    if (!hasReadingVoice()) {
      throw new AppError(409, 'no_voice', 'This server has no voice.');
    }

    const sentence = Sentence.safeParse(request.body);
    if (!sentence.success) {
      throw new AppError(400, 'text', 'There is nothing to say.');
    }

    const isWanted = () => !reply.raw.destroyed;

    const sound = await readOut(sentence.data, isWanted).catch(error => {
      context.log.error({ err: (error as Error).message }, 'reading voice');
      throw new AppError(502, 'voice_down', 'The voice isn’t working right now.');
    });

    return reply
      .type('audio/wav')
      .header('cache-control', 'no-store')
      .send(sound && Buffer.from(sound));
  });
};
