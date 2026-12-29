import type { GarmentType } from '../../../../domain/types.ts';
import { focusUnreadable } from '../../components/TextInput.tsx';
import { Button } from '../../components/ui/button.tsx';
import { Field } from '../../components/ui/field.tsx';
import { Input, Textarea } from '../../components/ui/input.tsx';
import { ChoiceSelect } from '../../components/ui/select.tsx';
import { TYPE_GROUPS } from './check-draft.ts';
import { listTypedSizes } from './judge-sizes.ts';
import { MeasurementTable } from './MeasurementTable.tsx';
import type { ShopCheckState } from './use-shop-check.ts';

const CHART_EXAMPLE = 'Size  S  M  L\nChest  51  54  57\nLength  69  71  73';

export function TypeAndSizes({ check }: { check: ShopCheckState }) {
  const { draft, change, changeType } = check;

  return (
    <div className="grid grid-cols-2 gap-3">
      <div className="grid gap-1.5 text-sm">
        <span className="font-medium" aria-hidden="true">
          Type
        </span>
        <ChoiceSelect
          aria-label="Type"
          placeholder="Choose"
          value={draft.type ?? ''}
          onChange={type => changeType(type as GarmentType)}
          groups={TYPE_GROUPS}
        />
      </div>
      <Field label="Sizes">
        <Input
          value={draft.sizes}
          autoComplete="off"
          autoCapitalize="characters"
          placeholder="M, L"
          maxLength={60}
          onChange={event => change({ sizes: event.target.value })}
        />
      </Field>
    </div>
  );
}

export function SizeChartForm({ check }: { check: ShopCheckState }) {
  const { draft, change } = check;
  const isTyping = draft.mode === 'numbers';

  return (
    <form
      noValidate
      className="grid gap-4"
      onSubmit={event => {
        event.preventDefault();

        if (!focusUnreadable(event.currentTarget)) {
          check.check();
        }
      }}
    >
      {!isTyping && (
        <Field label="Size chart from the shop">
          <Textarea
            rows={5}
            className="min-h-32"
            value={draft.chart}
            maxLength={20000}
            placeholder={CHART_EXAMPLE}
            onChange={event => change({ chart: event.target.value })}
          />
        </Field>
      )}
      <TypeAndSizes check={check} />
      {isTyping && draft.type && (
        <MeasurementTable
          type={draft.type}
          sizes={listTypedSizes(draft).map(({ size }) => size)}
          fits={draft.typedFits}
          onChange={typedFits => change({ typedFits })}
        />
      )}
      <div className="flex flex-wrap gap-2">
        {!isTyping && (
          <Button type="submit" variant="outline" size="sm" disabled={!!check.progress}>
            Check
          </Button>
        )}
        <Button
          variant="ghost"
          size="sm"
          onClick={() => change({ mode: isTyping ? 'chart' : 'numbers', readFits: null })}
        >
          {isTyping ? 'Paste chart' : 'Type measurements'}
        </Button>
        <Button variant="ghost" size="sm" onClick={check.closeChart}>
          {'Cancel'}
        </Button>
      </div>
    </form>
  );
}
