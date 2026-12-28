// The photos of the person that try-ons and the stylist work from. They stay on this server until one of the two is asked for.

import { type Ref, useRef, useState } from 'react';
import { Button } from '../../components/ui/button.tsx';
import { DropdownMenu, DropdownMenuItem } from '../../components/ui/dropdown-menu.tsx';
import { Icon } from '../../components/ui/Icon.tsx';
import { IconButton } from '../../components/ui/IconButton.tsx';
import { Sheet } from '../../components/ui/Sheet.tsx';
import { Spinner } from '../../components/ui/Spinner.tsx';
import { api, type RequestError } from '../../lib/api.ts';
import { cn } from '../../lib/cn.ts';
import { getMediaUrl } from '../../lib/garment.ts';
import { prepareUpload } from '../../lib/photo/files.ts';
import { type Kind, POSES, type Pose } from '../../lib/photo/outlines.ts';
import { useApp } from '../../lib/store.tsx';
import { usePhotoConsent } from '../you/use-photo-consent.tsx';
import { findLatestPhoto, PHOTO_KINDS, PHOTO_NAMES } from './body-photos.ts';

const BUST =
  'M0 243.5C20 238.5 57 229 62 213.5C65 204 62.5 180 59.5 160H140.5C137.5 180 135 204 138 213.5C143 229 180 238.5 200 243.5V300H0Z';
/** The same pose as a grey figure on a tile. */
const PosePicture = ({ kind }: { kind: Kind }) => (
  <svg
    viewBox="0 0 200 300"
    preserveAspectRatio={kind === 'face' ? 'xMidYMax slice' : undefined}
    className="absolute inset-0 size-full"
    fill="none"
    strokeLinecap="round"
    aria-hidden="true"
  >
    {kind === 'face' ? <FaceFigure /> : <StandingFigure pose={POSES[kind]} />}
  </svg>
);

const FaceFigure = () => (
  <>
    <path d={BUST} fill="#cfcfcf" />
    <path d={POSES.face.edge} fill="#dcdcdc" stroke="#a6a6a6" strokeWidth="1.5" />
    <path d="M78 118H90M110 118H122" stroke="#a6a6a6" strokeWidth="1.5" />
  </>
);

const StandingFigure = ({ pose }: { pose: Pose }) => (
  <>
    <path d="M30 281H170" stroke="#a6a6a6" strokeOpacity=".6" strokeWidth="1.2" />
    <path d={pose.edge} fill="#cfcfcf" stroke="#a6a6a6" strokeWidth="1.5" strokeLinejoin="round" />
    <path d={pose.inner} stroke="#a6a6a6" strokeWidth="1.2" />
  </>
);

/** Stores one photo of the person. The server refuses a doubtful one, unless it `isAccepted` as it is. */
async function saveBodyPhoto(kind: Kind, file: Blob, isAccepted: boolean) {
  const form = new FormData();
  form.append('kind', kind);
  if (isAccepted) {
    form.append('anyway', '1');
  }
  form.append('file', await prepareUpload(file), `${kind}.jpg`);
  await api('POST', '/api/body/photos', form);
}

/** Over a photo that is being sent or checked. */
const PhotoBusy = () => (
  <span className="absolute inset-0 grid place-items-center bg-white/80 [&_*]:text-neutral-900">
    <Spinner />
  </span>
);

/** A photo the server is not sure about, and why. */
interface DoubtfulPhoto {
  kind: Kind;
  file: File;
  reason: string;
}

function useAddPhoto() {
  const { showToast, refresh } = useApp();
  const [sending, setSending] = useState<Kind | null>(null);
  const [doubt, setDoubt] = useState<DoubtfulPhoto | null>(null);
  const add = async (kind: Kind, file: File, isAccepted = false) => {
    setDoubt(null);
    setSending(kind);
    try {
      await saveBodyPhoto(kind, file, isAccepted);
      await refresh();
      showToast('Added');
    } catch (error) {
      const failure = error as RequestError;
      if (failure.code === 'photo_check') {
        setDoubt({ kind, file, reason: failure.message });
      } else {
        showToast(failure.message, { bad: true });
      }
    }
    setSending(null);
  };
  return { sending, doubt, dropDoubt: () => setDoubt(null), add };
}

interface BodyPhotosProps {
  kinds?: Kind[];
  className?: string;
}

export function BodyPhotos({
  kinds = PHOTO_KINDS,
  className = 'grid-cols-3 sm:grid-cols-5',
}: BodyPhotosProps) {
  const { askFirst, sheet: consentSheet } = usePhotoConsent();
  const { sending, doubt, dropDoubt, add } = useAddPhoto();
  return (
    <>
      <ul className={cn('grid gap-x-2 gap-y-1', className)}>
        {kinds.map(kind => (
          <PhotoBox
            key={kind}
            kind={kind}
            isBusy={sending === kind}
            isLocked={!!sending}
            onAdd={file => askFirst(() => add(kind, file), file)}
          />
        ))}
      </ul>
      {consentSheet}
      {doubt && (
        <DoubtSheet
          doubt={doubt}
          onAccept={() => add(doubt.kind, doubt.file, true)}
          close={dropDoubt}
        />
      )}
    </>
  );
}

/** A laptop has no camera app, so there a file is chosen at once. */
const hasPhoneCamera = () => matchMedia('(pointer: coarse)').matches;

interface PhotoInputProps {
  ref: Ref<HTMLInputElement>;
  /** Opens the camera of the phone, on the side of the screen. It can be turned round there. */
  isCamera?: boolean;
  label: string;
  isDisabled: boolean;
  onFile: (file: File) => void;
}

const PhotoInput = ({ ref, isCamera, label, isDisabled, onFile }: PhotoInputProps) => (
  <input
    ref={ref}
    type="file"
    className="hidden"
    accept="image/jpeg,image/png,image/webp"
    aria-label={label}
    disabled={isDisabled}
    {...(isCamera && { capture: 'user' as const })}
    onChange={event => {
      const file = event.target.files?.[0];
      // or choosing the same file again would do nothing
      event.target.value = '';
      if (file) {
        onFile(file);
      }
    }}
  />
);

interface PhotoBoxProps {
  kind: Kind;
  isBusy: boolean;
  /** Another photo is being sent. */
  isLocked: boolean;
  onAdd: (file: File) => void;
}

function PhotoBox({ kind, isBusy, isLocked, onAdd }: PhotoBoxProps) {
  const { state: state, submitChange } = useApp();
  const camera = useRef<HTMLInputElement>(null);
  const library = useRef<HTMLInputElement>(null);
  const photo = findLatestPhoto(state.bodyPhotos, kind);
  const name = PHOTO_NAMES[kind];
  const remove = (id: string) =>
    submitChange('DELETE', `/api/body/photos/${id}`, undefined, 'Deleted');
  const box = (
    <button
      type="button"
      className="relative block aspect-[2/3] w-full overflow-hidden bg-tile text-neutral-900"
      aria-label={`${name} photo`}
      disabled={isLocked}
      // with a camera to choose from, the menu takes the tap
      onClick={hasPhoneCamera() ? undefined : () => library.current?.click()}
    >
      {photo ? (
        <img
          src={getMediaUrl(photo.id, 480)}
          alt=""
          className="absolute inset-0 size-full object-cover object-top"
        />
      ) : (
        <EmptyPhoto kind={kind} />
      )}
      {isBusy && <PhotoBusy />}
    </button>
  );
  return (
    <li>
      {hasPhoneCamera() ? (
        <DropdownMenu align="start" trigger={box}>
          <DropdownMenuItem onClick={() => camera.current?.click()}>Take photo</DropdownMenuItem>
          <DropdownMenuItem onClick={() => library.current?.click()}>Choose photo</DropdownMenuItem>
        </DropdownMenu>
      ) : (
        box
      )}
      <PhotoInput
        ref={camera}
        isCamera
        label={`Take the photo of your ${name.toLowerCase()}`}
        isDisabled={isLocked}
        onFile={onAdd}
      />
      <PhotoInput
        ref={library}
        label={`${photo ? 'Replace' : 'Add'} the photo of your ${name.toLowerCase()}`}
        isDisabled={isLocked}
        onFile={onAdd}
      />
      <div className="flex min-h-11 items-center justify-between gap-1 text-[13px]">
        <span className="truncate">{name}</span>
        {photo && (
          <IconButton
            icon="trash"
            label={`Delete ${name.toLowerCase()} photo`}
            title="Delete"
            iconSize={16}
            className="-mr-2 shrink-0"
            onClick={() => remove(photo.id)}
          />
        )}
      </div>
    </li>
  );
}

/** The pose as an example, with a camera on it. */
const EmptyPhoto = ({ kind }: { kind: Kind }) => (
  <>
    <PosePicture kind={kind} />
    <span className="absolute inset-0 grid place-items-center">
      <span className="grid size-10 place-items-center rounded-full bg-white">
        <Icon name="camera" />
      </span>
    </span>
  </>
);

interface DoubtSheetProps {
  doubt: DoubtfulPhoto;
  onAccept: () => void;
  close: () => void;
}

const DoubtSheet = ({ doubt, onAccept, close }: DoubtSheetProps) => (
  <Sheet title="Check photo" close={close}>
    <p className="text-sm">{doubt.reason}</p>
    <div className="flex justify-end gap-2">
      <Button variant="outline" onClick={onAccept}>
        Use anyway
      </Button>
      <Button onClick={close}>Choose another</Button>
    </div>
  </Sheet>
);
