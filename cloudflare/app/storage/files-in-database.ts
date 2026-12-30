import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { Readable } from 'node:stream';
import {
  type Content,
  checkKey,
  type Files,
  type Span,
  type StoredFile,
} from '../../../server/storage/storage.ts';
import { getStorage } from './storage.ts';

const PIECE = 1_900_000;

interface Row extends Record<string, SqlStorageValue> {
  key: string;
  bytes: number;
  at: number;
  sum: string;
}

const run = <Kind extends Record<string, SqlStorageValue>>(
  text: string,
  ...values: SqlStorageValue[]
) => getStorage().sql.exec<Kind>(text, ...values);

let isReady = false;

function open() {
  if (!isReady) {
    run(
      'create table if not exists komoda_files (key text primary key, bytes integer, at integer, sum text) without rowid',
    );

    run(
      'create table if not exists komoda_file_pieces (key text, n integer, data blob, primary key (key, n)) without rowid',
    );

    isReady = true;
  }
}

export function countStoredBytes() {
  open();
  return run<{ bytes: number }>('select total(bytes) as bytes from komoda_files').one().bytes;
}

function find(key: string): StoredFile | null {
  open();
  return run<Row>('select * from komoda_files where key = ?', checkKey(key)).toArray()[0] ?? null;
}

function* readPieces(key: string, { from, to }: Span) {
  for (let n = Math.floor(from / PIECE); n * PIECE <= to; n++) {
    const [row] = run<{ data: ArrayBuffer }>(
      'select data from komoda_file_pieces where key = ? and n = ?',
      key,
      n,
    ).toArray();

    const start = Math.max(0, from - n * PIECE);
    yield Buffer.from(row.data).subarray(start, to - n * PIECE + 1);
  }
}

function forget(key: string) {
  run('delete from komoda_file_pieces where key = ?', key);
  run('delete from komoda_files where key = ?', key);
}

export const filesInDatabase: Files = {
  kind: 'bucket',
  name: 'the database',

  async put(key: string, content: Content) {
    const data = Buffer.isBuffer(content) ? content : await readFile(content.file);
    const sum = createHash('md5').update(data).digest('hex');
    checkKey(key);
    open();

    getStorage().transactionSync(() => {
      forget(key);

      for (let n = 0; n * PIECE < data.length; n++) {
        const piece = new Uint8Array(data.subarray(n * PIECE, (n + 1) * PIECE)).buffer;
        run('insert into komoda_file_pieces values (?, ?, ?)', key, n, piece);
      }

      run('insert into komoda_files values (?, ?, ?, ?)', key, data.length, Date.now(), sum);
    });

    return { bytes: data.length, sum };
  },

  async get(key) {
    const file = find(key);
    return file && Buffer.concat([...readPieces(key, { from: 0, to: file.bytes - 1 })]);
  },

  async open(key, span) {
    const file = find(key);
    if (!file) {
      return null;
    }

    const wanted = span ?? { from: 0, to: file.bytes - 1 };
    return { stream: Readable.from(readPieces(key, wanted)), bytes: file.bytes };
  },

  async head(key) {
    return find(key);
  },

  async remove(keys) {
    open();

    getStorage().transactionSync(() => {
      for (const key of keys) {
        forget(key);
      }
    });
  },

  async list(prefix) {
    open();
    const end = `${prefix}\uffff`;

    return run<Row>(
      'select * from komoda_files where key >= ? and key < ? order by key',
      prefix,
      end,
    ).toArray();
  },

  async copy(from, to) {
    const data = await filesInDatabase.get(from);

    if (data) {
      await filesInDatabase.put(to, data);
    }
  },
};

export function forgetFilesInDatabase() {
  run('drop table if exists komoda_files');
  run('drop table if exists komoda_file_pieces');
}
