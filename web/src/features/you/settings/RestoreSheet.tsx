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

function useRestore() {
  const [progress, setProgress] = useState<number | null>(null);
  const running = useRef<XMLHttpRequest | null>(null);
  useEffect(() => () => running.current?.abort(), []);

  const send = (file: File) =>
    new Promise<true>((resolve, reject) => {
      setProgress(0);
      const form = new FormData();
      form.append('file', file);
      const request = new XMLHttpRequest();
      running.current = request;
      request.open('POST', '/api/restore');
      request.setRequestHeader('x-dresser', '1');
      request.setRequestHeader('x-dresser-who', getPersonHeader());

      request.upload.onprogress = event =>
        setProgress(event.lengthComputable ? event.loaded / event.total : 0);

      request.onload = () => {
        setProgress(null);

        if (request.status === 200) {
          resolve(true);
        } else {
          reject(readFailure(request));
        }
      };

      request.onerror = () => {
        setProgress(null);
        reject(new Error('Connection lost. Nothing was changed'));
      };

      request.send(form);
    });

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
