import { type ChangeEvent, type FormEvent, type KeyboardEvent, useMemo } from 'react';
import type { Item } from '../../../../domain/types.ts';
import { Icon } from '../../components/ui/Icon.tsx';
import { Input } from '../../components/ui/input.tsx';
import { useList } from '../../lib/list.ts';
import { useApp } from '../../lib/store.tsx';
import { useUnsavedText } from '../../lib/use-unsaved-text.ts';
import { readList } from './read-list.ts';
import { REPLACE_TAG } from './replace-tag.ts';

const MOST = 30;
const LONGEST = 40;
const SUGGESTIONS_ID = 'it-tags';

const Tag = ({ name, onRemove }: { name: string; onRemove: () => void }) => (
  <span className="inline-flex items-center rounded-md border pl-3 text-sm">
    {name}
    <button
      type="button"
      className="grid size-11 place-items-center pointer-fine:size-9 text-muted-foreground hover:text-foreground"
      aria-label={`Remove ${name}`}
      onClick={onRemove}
    >
      <Icon name="close" size={14} />
    </button>
  </span>
);

export function GarmentTags({ item }: { item: Item }) {
  const { state, submitChange } = useApp();
  const [tags, changeTags] = useList(item.tags, (tags, text) =>
    submitChange('PATCH', `/api/items/${item.id}`, { tags }, text),
  );

  const suggestions = useMemo(() => {
    const used = new Set(state.items.flatMap(other => other.tags));
    return [...used].filter(tag => tag !== REPLACE_TAG && !tags.includes(tag)).sort();
  }, [state.items, tags]);

  const add = (added: string[]) => {
    if (added.some(tag => !tags.includes(tag))) {
      changeTags(list => [...new Set([...list, ...added])], 'Tag added');
    }
  };

  const remove = (tag: string) =>
    changeTags(list => list.filter(other => other !== tag), 'Tag removed');

  return (
    <div className="flex flex-wrap items-center gap-2" aria-label="Tags">
      {tags
        .filter(tag => tag !== REPLACE_TAG)
        .map(tag => (
          <Tag key={tag} name={tag} onRemove={() => remove(tag)} />
        ))}
      <NewTag suggestions={suggestions} onAdd={add} />
    </div>
  );
}

interface NewTagProps {
  suggestions: string[];
  onAdd: (tags: string[]) => void;
}

function NewTag({ suggestions, onAdd }: NewTagProps) {
  const { text, change, finish } = useUnsavedText('', async typed => {
    onAdd(readList(typed, MOST, LONGEST));
    return true;
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    finish();
  };

  const type = (event: ChangeEvent<HTMLInputElement>) => {
    const field = event.target;
    change(field.value);

    if (field.value.endsWith(',')) {
      setTimeout(() => field.value.endsWith(',') && finish());
    }
  };

  const addAfterEnter = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
      setTimeout(finish);
    }
  };

  return (
    <form className="w-32" onSubmit={submit}>
      <Input
        aria-label="Add tag"
        list={SUGGESTIONS_ID}
        autoCapitalize="none"
        autoComplete="off"
        enterKeyHint="done"
        maxLength={LONGEST}
        placeholder="Add tag"
        className="h-11 pointer-fine:h-9"
        value={text}
        onChange={type}
        onKeyDown={addAfterEnter}
        onBlur={finish}
      />
      <datalist id={SUGGESTIONS_ID}>
        {suggestions.map(tag => (
          <option key={tag} value={tag} />
        ))}
      </datalist>
    </form>
  );
}
