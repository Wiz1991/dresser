import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const SOURCE =
  'https://huggingface.co/Supertone/supertonic-3/resolve/3cadd1ee6394adea1bd021217a0e650ede09a323';

const FILES = {
  'onnx/duration_predictor.onnx':
    'c3eb91414d5ff8a7a239b7fe9e34e7e2bf8a8140d8375ffb14718b1c639325db',
  'onnx/text_encoder.onnx': 'c7befd5ea8c3119769e8a6c1486c4edc6a3bc8365c67621c881bbb774b9902ff',
  'onnx/vector_estimator.onnx': '883ac868ea0275ef0e991524dc64f16b3c0376efd7c320af6b53f5b780d7c61c',
  'onnx/vocoder.onnx': '085de76dd8e8d5836d6ca66826601f615939218f90e519f70ee8a36ed2a4c4ba',
  'onnx/unicode_indexer.json': '9bf7346e43883a81f8645c81224f786d43c5b57f3641f6e7671a7d6c493cb24f',
  'voice_styles/F1.json': 'bbdec6ee00231c2c742ad05483df5334cab3b52fda3ba38e6a07059c4563dbc2',
  LICENSE: '0d944a9110fed9a9602d60e0423a272903e7bd21ab060490774efc77c2275e9f',
};

const TRIES = 4;
const PATIENCE = 5 * 60_000;
const FOLDER = join(import.meta.dirname, 'model');

async function download(path: string, hash: string) {
  const answer = await fetch(`${SOURCE}/${path}`, { signal: AbortSignal.timeout(PATIENCE) });

  if (!answer.ok) {
    throw new Error(`${path}: the server answered ${answer.status}`);
  }

  const file = Buffer.from(await answer.arrayBuffer());

  if (createHash('sha256').update(file).digest('hex') !== hash) {
    throw new Error(`${path}: this is not the file that was tested`);
  }

  return file;
}

async function downloadPatiently(path: string, hash: string, tries = TRIES): Promise<Buffer> {
  try {
    return await download(path, hash);
  } catch (error) {
    if (tries === 1) {
      throw error;
    }

    console.log(`${String(error)}, trying again`);
    return downloadPatiently(path, hash, tries - 1);
  }
}

await mkdir(FOLDER, { recursive: true });

for (const [path, hash] of Object.entries(FILES)) {
  const name = path.split('/').at(-1)!;
  await writeFile(join(FOLDER, name), await downloadPatiently(path, hash));
  console.log(name);
}
