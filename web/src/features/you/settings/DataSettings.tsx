import { useEffect, useState } from 'react';
import { SectionHeading } from '../../../components/SectionHeading.tsx';
import { Button } from '../../../components/ui/button.tsx';
import { Icon } from '../../../components/ui/Icon.tsx';
import { IconButton } from '../../../components/ui/IconButton.tsx';
import { api } from '../../../lib/api.ts';
import { MovingList } from '../../../lib/motion/moving.tsx';
import { useApp } from '../../../lib/store.tsx';
import { formatCount } from '../../../lib/words.ts';
import { SettingButton } from './SettingControls.tsx';
import { SettingRow, SettingRows } from './SettingRow.tsx';
import { formatBytes } from './setting-text.ts';
import type { ServerInfo, SettingsSheetName, Uses } from './setting-types.ts';

interface Memory {
  id: string;
  text: string;
}

function Remembered() {
  const { state, submitChange } = useApp();
  const [memories, setMemories] = useState<Memory[]>([]);

  useEffect(() => {
    api<{ data: Memory[] }>('GET', '/api/memory').then(
      answer => setMemories(answer.data),
      () => {},
    );
  }, [state.rev]);

  if (!memories.length) {
    return null;
  }

  return (
    <section aria-label="Assistant memory">
      <SectionHeading title="Assistant memory" />
      <MovingList className="divide-y border-y">
        {memories.map(memory => (
          <li key={memory.id} className="flex min-h-12 items-center gap-4 text-sm">
            <span className="min-w-0 flex-1 py-2 break-words">{memory.text}</span>
            <IconButton
              icon="trash"
              label={`Delete ${memory.text}`}
              title="Delete"
              iconSize={18}
              onClick={() =>
                void submitChange('DELETE', `/api/memory/${memory.id}`, undefined, 'Deleted')
              }
            />
          </li>
        ))}
      </MovingList>
    </section>
  );
}

function describeBackup(itemCount: number, pictures?: ServerInfo['pictures']) {
  const items = formatCount(itemCount, 'item');

  if (!pictures?.n) {
    return items;
  }

  return `${items}, ${formatCount(pictures.n, 'picture')}, ${formatBytes(pictures.bytes)}`;
}

const describeUses = (uses: Uses[]) =>
  uses
    .map(({ name, used, most }) => `${used} of ${most} ${name === 'tryons' ? 'try-ons' : name}`)
    .join(', ');

interface DataSettingsProps {
  server: ServerInfo | null;
  onOpen: (sheet: SettingsSheetName) => void;
}

export function DataSettings({ server, onOpen }: DataSettingsProps) {
  const { state } = useApp();
  const { pictures, limits, storageMb } = server ?? {};

  return (
    <>
      <SettingRows>
        <SettingRow title="Backup" note={describeBackup(state.items.length, pictures)}>
          <Button
            variant="outline"
            size="sm"
            href="/api/export"
            download
            aria-label="Download backup"
          >
            <Icon name="download" />
            Download
          </Button>
        </SettingRow>
        <SettingRow title="Restore" note="Replaces everything here">
          <SettingButton label="Restore backup" onClick={() => onOpen('restore')}>
            <Icon name="upload" />
            Restore
          </SettingButton>
        </SettingRow>
        {!!limits?.uses.length && (
          <SettingRow
            title={limits.isTrial ? 'AI trial' : 'AI this month'}
            note={describeUses(limits.uses)}
          />
        )}
        {pictures && typeof storageMb === 'number' && (
          <SettingRow
            title="Picture storage"
            note={`${formatBytes(pictures.bytes)} of ${storageMb} MB`}
          />
        )}
        <SampleRow count={state.items.filter(item => item.sample).length} />
      </SettingRows>
      <Remembered />
    </>
  );
}

function SampleRow({ count }: { count: number }) {
  const { submitChange } = useApp();

  return (
    <SettingRow title="Sample wardrobe" note={count ? formatCount(count, 'item') : undefined}>
      {count ? (
        <SettingButton
          label="Remove sample wardrobe"
          onClick={() => submitChange('DELETE', '/api/sample', undefined, 'Sample removed')}
        >
          Remove
        </SettingButton>
      ) : (
        <SettingButton
          label="Add sample wardrobe"
          onClick={() => submitChange('POST', '/api/sample', undefined, 'Sample added')}
        >
          Add
        </SettingButton>
      )}
    </SettingRow>
  );
}
