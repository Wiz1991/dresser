import { Field } from '../../components/ui/field.tsx';
import { Textarea } from '../../components/ui/input.tsx';
import { useApp } from '../../lib/store.tsx';
import { useUnsavedText } from '../../lib/use-unsaved-text.ts';

const LONGEST_NOTE = 400;

export function LikeToWear() {
  const { state, submitChange } = useApp();

  const { text, change, finish } = useUnsavedText(state.settings.look.note ?? '', note =>
    submitChange('PATCH', '/api/settings', { look: { note: note || null } }, 'Saved'),
  );

  return (
    <Field label="What you like to wear">
      <Textarea
        value={text}
        maxLength={LONGEST_NOTE}
        rows={3}
        placeholder="Heavy cotton, nothing tight, no logos"
        onChange={event => change(event.target.value)}
        onBlur={finish}
      />
    </Field>
  );
}
