import type { Item } from '../../../../domain/types.ts';
import { Button } from '../../components/ui/button.tsx';
import { Folded } from '../../components/ui/collapsible.tsx';
import { Spinner } from '../../components/ui/Spinner.tsx';
import { copyText } from '../../lib/copy-text.ts';
import { removeFullStop } from '../../lib/drop-full-stop.ts';
import { parseSizes } from '../../lib/fitcheck/sizes.ts';
import { writeQuestion } from '../../lib/fitcheck/wording.ts';
import { getShopLink } from '../../lib/shop-link.ts';
import { useApp } from '../../lib/store.tsx';
import { FitDetails } from '../fit/FitDetails.tsx';
import { SizeOptions } from '../fit/SizeOptions.tsx';
import { Verdict } from '../fit/Verdict.tsx';
import type { SizeVerdict } from './judge-sizes.ts';
import { SizeChartForm, TypeAndSizes } from './SizeChartForm.tsx';
import type { ShopCheckState } from './use-shop-check.ts';

interface SizeSectionProps {
  check: ShopCheckState;
  verdict: SizeVerdict | null;
  product: Item;
  name: string;
}

export function SizeSection(props: SizeSectionProps) {
  const { check, verdict } = props;
  const { draft, progress, error } = check;
  if (draft.page?.isOtherThing) {
    return null;
  }

  const isChartOpen = draft.mode === 'numbers' || (draft.mode === 'chart' && !verdict?.advice);

  return (
    <section aria-label="Size" className="grid gap-4 border-t pt-4">
      <h3 className="text-sm font-medium">Size</h3>
      {isChartOpen && <SizeChartForm check={check} />}
      {progress && <Spinner label={progress} />}
      {error && <CheckErrorLine check={check} />}
      <div className="grid gap-4 empty:hidden" aria-live="polite">
        {verdict && !progress && <SizeResult {...props} verdict={verdict} />}
      </div>
      {!verdict && !progress && !error && draft.mode === 'link' && <SizeStart check={check} />}
    </section>
  );
}

function CheckErrorLine({ check }: { check: ShopCheckState }) {
  const { error, draft } = check;

  return (
    <div className="flex flex-wrap items-center gap-3" role="alert">
      <p className="text-sm text-destructive">{removeFullStop(error)}</p>
      {draft.mode === 'link' && (
        <Button variant="outline" size="sm" onClick={() => check.check()}>
          Try again
        </Button>
      )}
    </div>
  );
}

function SizeStart({ check }: { check: ShopCheckState }) {
  const { draft } = check;

  return (
    <>
      {draft.page?.note && (
        <p className="text-sm text-muted-foreground">{removeFullStop(draft.page.note)}</p>
      )}
      {draft.page && <TypeAndSizes check={check} />}
      <div>
        <Button variant="outline" size="sm" onClick={() => check.check()}>
          Check size
        </Button>
      </div>
    </>
  );
}

interface SizeResultProps extends SizeSectionProps {
  verdict: SizeVerdict;
}

function SizeResult(props: SizeResultProps) {
  const { check, verdict, product } = props;
  const { sizes, advice, selected } = verdict;
  if (!advice) {
    return <UnknownFit {...props} />;
  }

  const best = sizes[advice.at];

  return (
    <>
      <Verdict
        verdict={best.judged.k}
        text={best.size ? removeFullStop(advice.text) : best.judged.text}
      />
      {sizes.length > 1 && (
        <SizeOptions
          sizes={sizes}
          chosenIndex={verdict.selectedIndex}
          onChoose={selectedIndex => check.change({ selectedIndex })}
        />
      )}
      {selected.judged.k === 'unknown' && <Verdict verdict="unknown" text={selected.judged.text} />}
      <GuideLink guide={selected.guide} />
      <div className="border-t">
        {selected.judged.k !== 'unknown' && (
          <Folded title="Measurements">
            <FitDetails item={product} judged={selected.judged} bodyChart={selected.bodyChart} />
          </Folded>
        )}
        {check.draft.mode !== 'numbers' && <OtherSizes check={check} />}
      </div>
    </>
  );
}

const OtherSizes = ({ check }: { check: ShopCheckState }) => (
  <Folded title="Other sizes">
    <TypeAndSizes check={check} />
    <div>
      <Button variant="outline" size="sm" onClick={() => check.check()}>
        Check
      </Button>
    </div>
  </Folded>
);

const GUIDE_NAMES = {
  men: "Men's size guide",
  women: "Women's size guide",
  any: 'Size guide',
};

function GuideLink({ guide }: Pick<SizeVerdict['selected'], 'guide'>) {
  const link = guide && getShopLink(guide.url);
  if (!link) {
    return null;
  }

  return (
    <p className="text-[13px] text-muted-foreground">
      <a href={link} target="_blank" rel="noopener noreferrer" className="hit">
        {GUIDE_NAMES[guide.department]}, {guide.name}
      </a>
    </p>
  );
}

function UnknownFit({ check, verdict, name }: SizeResultProps) {
  const isBodyMissing = verdict.selected.judged.why === 'body';

  return (
    <>
      <Verdict verdict="unknown" text="Fit unknown" />
      {verdict.notes.map(note => (
        <p key={note} className="text-sm text-muted-foreground">
          {removeFullStop(note)}
        </p>
      ))}
      <GuideLink guide={verdict.selected.guide} />
      {isBodyMissing ? (
        <div>
          <Button size="sm" variant="outline" href="#you-size">
            Add my size
          </Button>
        </div>
      ) : (
        <>
          {check.draft.mode === 'link' && (
            <div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => check.change({ mode: 'chart', readFits: null })}
              >
                Add size chart
              </Button>
            </div>
          )}
          <ShopMessage check={check} name={name} />
        </>
      )}
    </>
  );
}

function ShopMessage({ check, name }: Pick<SizeResultProps, 'check' | 'name'>) {
  const { showToast } = useApp();
  const { type, sizes } = check.draft;
  if (!type) {
    return null;
  }

  const question = writeQuestion(type, parseSizes(sizes), name);

  const copy = async () => {
    const isCopied = await copyText(question);
    showToast(isCopied ? 'Copied' : 'Select and copy the text');
  };

  return (
    <div className="border-t">
      <Folded title="Message to the shop">
        <p>{question}</p>
        <div>
          <Button variant="outline" size="sm" onClick={copy}>
            Copy
          </Button>
        </div>
      </Folded>
    </div>
  );
}
