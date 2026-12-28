import type { Item } from '../../../../domain/types.ts';
import { Button } from '../../components/ui/button.tsx';
import { Folded } from '../../components/ui/collapsible.tsx';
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
import type { ShopCheckState } from './use-shop-check.ts';

interface CheckResultProps {
  check: ShopCheckState;
  verdict: SizeVerdict;
  product: Item;
  name: string;
}

export function CheckResult(props: CheckResultProps) {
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
      {selected.judged.k === 'unknown' ? (
        <Verdict verdict="unknown" text={selected.judged.text} />
      ) : (
        <FitDetails item={product} judged={selected.judged} bodyChart={selected.bodyChart} />
      )}
      <GuideLink guide={selected.guide} />
    </>
  );
}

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
    <p className="-mt-3 text-[13px] text-muted-foreground">
      <a href={link} target="_blank" rel="noopener noreferrer" className="hit">
        {GUIDE_NAMES[guide.department]}, {guide.name}
      </a>
    </p>
  );
}

function UnknownFit({ check, verdict, name }: CheckResultProps) {
  const isBodyMissing = verdict.selected.judged.why === 'body';

  return (
    <>
      <Verdict verdict="unknown" text="Fit unknown" />
      {verdict.notes.map(note => (
        <p key={note} className="-mt-4 text-sm text-muted-foreground">
          {removeFullStop(note)}
        </p>
      ))}
      <GuideLink guide={verdict.selected.guide} />
      {isBodyMissing ? (
        <div>
          <Button size="sm" href="#you-size">
            Add my size
          </Button>
        </div>
      ) : (
        <>
          {check.draft.mode === 'link' && <OtherWays change={check.change} />}
          {check.isTypeKnown && <ShopMessage check={check} name={name} />}
        </>
      )}
    </>
  );
}

const OtherWays = ({ change }: Pick<ShopCheckState, 'change'>) => (
  <div className="flex flex-wrap gap-2">
    <Button variant="outline" size="sm" onClick={() => change({ mode: 'chart', readFits: null })}>
      Paste chart
    </Button>
    <Button variant="outline" size="sm" onClick={() => change({ mode: 'numbers' })}>
      Enter numbers
    </Button>
  </div>
);

function ShopMessage({ check, name }: Pick<CheckResultProps, 'check' | 'name'>) {
  const { showToast } = useApp();
  const question = writeQuestion(check.draft.type, parseSizes(check.draft.sizes), name);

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
