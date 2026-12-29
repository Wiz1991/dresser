import { describeLook } from '../../../../../domain/clothes/names.ts';
import { createLocalTime, getLocalDate } from '../../../../../domain/time.ts';
import { TextInput } from '../../../components/TextInput.tsx';
import { Field } from '../../../components/ui/field.tsx';
import { Input } from '../../../components/ui/input.tsx';
import { cn } from '../../../lib/cn.ts';
import { readList } from '../read-list.ts';
import { FIELD_GRID } from './FormField.tsx';
import type { GarmentFormState } from './use-garment-form.ts';

const MOST_TAGS = 30;
const LONGEST_TAG = 40;
const MOST_NAMES = 12;
const LONGEST_NAME = 60;

const toDateValue = (time: number) => getLocalDate(time).toLocaleDateString('sv');

function readDate(value: string) {
  const [year, month, date] = value.split('-').map(Number);
  return createLocalTime(year, month - 1, date, 12);
}

function readLink(text: string) {
  const typed = text.trim();
  const url = !typed || /^https?:\/\//i.test(typed) ? typed : `https://${typed}`;
  return !url || /^https?:\/\/[^\s.]+\.[^\s.]\S+$/i.test(url) ? url : null;
}

const findLinkProblem = (text: string) =>
  readLink(text) === null ? 'That is not a web address' : undefined;

interface OtherFieldsProps {
  form: GarmentFormState;
  hasOwnPage?: boolean;
}

export const OtherFields = ({ form, hasOwnPage }: OtherFieldsProps) => (
  <div className={cn(FIELD_GRID, 'border-t pt-5')}>
    <PurchaseFields form={form} />
    <Field label="Description" className="col-span-full">
      <TextInput
        isMultiline
        value={form.item.look ?? ''}
        onChange={look => form.change({ look })}
        maxLength={300}
        placeholder={describeLook({ ...form.item, look: undefined })}
      />
    </Field>
    <Field label="You call it" className="col-span-full">
      <TextInput
        value={(form.item.calls ?? []).join(', ')}
        onChange={text => form.change({ calls: readList(text, MOST_NAMES, LONGEST_NAME) })}
        autoCapitalize="none"
        placeholder="my Berlin shirt"
      />
    </Field>
    {!hasOwnPage && <TagAndNoteFields form={form} />}
  </div>
);

const PurchaseFields = ({ form: { item, change, needsCheck } }: { form: GarmentFormState }) => (
  <>
    <Field label="Bought">
      <Input
        type="date"
        className="appearance-none max-[359px]:px-2 max-[359px]:text-sm"
        max={toDateValue(Date.now())}
        value={item.bought ? toDateValue(item.bought) : ''}
        onChange={({ target }) =>
          change({ bought: target.value ? readDate(target.value) : undefined })
        }
      />
    </Field>
    <Field label="Shop">
      <TextInput value={item.store ?? ''} onChange={store => change({ store })} maxLength={80} />
    </Field>
    <Field label="Code" isUnsure={needsCheck('code')}>
      <TextInput
        value={item.code ?? ''}
        onChange={code => change({ code })}
        maxLength={60}
        autoCapitalize="characters"
      />
    </Field>
    <Field label="Link">
      <TextInput
        inputMode="url"
        autoCapitalize="none"
        value={item.url ?? ''}
        findProblem={findLinkProblem}
        onChange={text => change({ url: readLink(text) ?? undefined })}
        placeholder="https://"
      />
    </Field>
  </>
);

const TagAndNoteFields = ({ form: { item, change } }: { form: GarmentFormState }) => (
  <>
    <Field label="Tags" className="col-span-full">
      <TextInput
        value={item.tags.join(', ')}
        onChange={text => change({ tags: readList(text, MOST_TAGS, LONGEST_TAG) })}
        autoCapitalize="none"
        placeholder="work, summer"
      />
    </Field>
    <Field label="Notes" className="col-span-full">
      <TextInput
        isMultiline
        value={item.notes ?? ''}
        onChange={notes => change({ notes })}
        maxLength={2000}
      />
    </Field>
  </>
);
