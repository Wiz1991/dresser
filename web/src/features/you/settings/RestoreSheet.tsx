import { useEffect, useRef, useState } from 'react';
import { Field } from '../../../components/ui/field.tsx';
import { Input } from '../../../components/ui/input.tsx';
import { Progress } from '../../../components/ui/progress.tsx';
import { Sheet } from '../../../components/ui/Sheet.tsx';
import { getPersonHeader } from '../../../lib/api.ts';
import { useApp } from '../../../lib/store.tsx';
import { formatCount } from '../../../lib/words.ts';
import { useBodyConsent } from '../use-body-consent.tsx';
import { SheetNote } from './SheetParts.tsx';

class NeedsConsent extends Error {}

function readFailure({ status, responseText }: XMLHttpRequest) {
  let answer: { error?: string; code?: string } = {};

  try {
    answer = JSON.parse(responseText);
  } catch {}

  if (answer.code === 'needs_consent') {
    return new NeedsConsent(answer.error);
  }

  return new Error(answer.error ?? describeFailure(status));
}

function describeFailure(status: number) {
  return status === 413
    ? 'File too large for the proxy. Raise its upload limit'
    : 'The server didn’t answer. Nothing was changed';
}

const PIECE = 20 * 2 ** 20;
const LARGEST_IN_ONE = 50 * 2 ** 20;

function useRestore() {
  const [progress, setProgress] = useState<number | null>(null);
  const running = useRef<XMLHttpRequest | null>(null);
  const isClosed = useRef(false);

  useEffect(() => {
    isClosed.current = false;

    return () => {
      isClosed.current = true;
      running.current?.abort();
    };
  }, []);

  const request = (
    method: string,
    path: string,
    body: Blob | FormData,
    onSent: (sent: number) => void,
  ) =>
    new Promise<void>((resolve, reject) => {
      const sending = new XMLHttpRequest();
      running.current = sending;
      sending.open(method, path);
      sending.setRequestHeader('x-dresser', '1');
      sending.setRequestHeader('x-dresser-who', getPersonHeader());
      sending.upload.onprogress = event => onSent(event.loaded);
      sending.onload = () => (sending.status === 200 ? resolve() : reject(readFailure(sending)));
      sending.onerror = () => reject(new Error('Connection lost. Nothing was changed'));
      sending.send(body);
    });

  const sendWhole = (file: File) => {
    const form = new FormData();
    form.append('file', file);

    return request('POST', '/api/restore', form, sent =>
      setProgress(Math.min(1, sent / file.size)),
    );
  };

  const sendPieces = async (file: File) => {
    const path = `/api/restore/${crypto.randomUUID()}`;
    const parts = Math.ceil(file.size / PIECE);

    for (let part = 0; part < parts && !isClosed.current; part++) {
      const from = part * PIECE;
      const piece = new Blob([file.slice(from, from + PIECE)], {
        type: 'application/octet-stream',
      });
      const show = (sent: number) => setProgress(Math.min(0.999, (from + sent) / file.size));
      await request('PUT', `${path}/${part}`, piece, show);
    }

    if (isClosed.current) {
      return;
    }

    setProgress(1);
    const end = new Blob([JSON.stringify({ parts })], { type: 'application/json' });
    await request('POST', path, end, () => {});
  };

  const send = async (file: File) => {
    setProgress(0);

    try {
      await (file.size > LARGEST_IN_ONE ? sendPieces(file) : sendWhole(file));
    } finally {
      setProgress(null);
    }
  };

  return { progress, send };
}

interface RestoreSheetProps {
  pictureCount: number;
  close: () => void;
}

export function RestoreSheet({ pictureCount, close }: RestoreSheetProps) {
  const { state, refresh, showToast } = useApp();
  const [file, setFile] = useState<File | null>(null);
  const { progress, send } = useRestore();
  const { askFirst, sheet: consentSheet } = useBodyConsent();

  const restore = async () => {
    try {
      await send(file!);
    } catch (problem) {
      if (!(problem instanceof NeedsConsent)) {
        throw problem;
      }

      askFirst(restoreAfterConsent);
      return;
    }

    showToast('Restored');
    refresh();
    return true;
  };

  const restoreAfterConsent = async () => {
    try {
      if (await restore()) {
        close();
      }
    } catch (problem) {
      showToast((problem as Error).message, { bad: true });
    }
  };

  const isBusy = progress !== null;
  const isBeingReplaced = isBusy && progress >= 1;

  if (consentSheet) {
    return consentSheet;
  }

  return (
    <Sheet
      title="Restore"
      onDo={restore}
      action="Replace"
      isDestructive
      isBlocked={!file || isBusy}
      close={() => {
        if (!isBeingReplaced) {
          close();
        }
      }}
    >
      <p className="text-sm">
        Replaces {formatCount(state.items.length, 'item')}
        {', '}
        {pictureCount > 0 && `${formatCount(pictureCount, 'picture')}, `}
        plans and history.
      </p>
      <div hidden={isBusy}>
        <Field label="Backup file">
          <Input
            type="file"
            accept=".zip,application/zip"
            className="h-11 cursor-pointer py-1.5 text-sm file:mr-3"
            onChange={event => setFile(event.target.files?.[0] ?? null)}
          />
        </Field>
      </div>
      {isBusy ? (
        <UploadProgress progress={progress} />
      ) : (
        <SheetNote>Connections and tablets are kept.</SheetNote>
      )}
    </Sheet>
  );
}

function UploadProgress({ progress }: { progress: number }) {
  const percent = progress * 100;

  return (
    <div className="grid gap-2" role="status">
      <Progress value={percent} aria-label="Upload" />
      <SheetNote>
        {progress < 1 ? `Uploading ${Math.round(percent)}%` : 'Checking pictures'}
      </SheetNote>
    </div>
  );
}
