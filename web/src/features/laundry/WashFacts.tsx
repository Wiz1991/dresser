import type { ReactNode } from 'react';
import type { Setting } from '../../../../domain/laundry/programmes.ts';
import {
  formatMinutes,
  formatSetting,
  formatTemperature,
  getSetting,
} from '../../../../domain/laundry/wash-words.ts';
import type { Wash } from '../../../../domain/laundry/washes.ts';
import type { Item } from '../../../../domain/types.ts';
import { GarmentPile } from '../../components/outfit/GarmentPile.tsx';
import { Stage } from '../../components/stage/OutfitStage.tsx';
import { cn } from '../../lib/cn.ts';
import { useApp } from '../../lib/store.tsx';
import { keepTimesTogether } from '../planning/load-words.ts';
import { listDryerLines } from './wash-text.ts';

interface FactProps {
  name: string;
  isSmall?: boolean;
  isUrgent?: boolean;
  children: ReactNode;
}

export const Fact = ({ name, isSmall, isUrgent, children }: FactProps) => (
  <div className="flex min-h-10 items-center justify-between gap-4 py-1.5">
    <dt className="shrink-0 text-[15px] text-muted-foreground">{name}</dt>
    <dd
      className={cn(
        'text-right [overflow-wrap:anywhere]',
        isSmall ? 'text-[15px]' : 'text-lg leading-snug font-medium',
        isUrgent && 'text-destructive',
      )}
    >
      {children}
    </dd>
  </div>
);

type MachineFact = [name: string, value: ReactNode];

function listMachineFacts(wash: Wash): MachineFact[] {
  if (wash.k === 'clean' || wash.k === 'wipe') {
    return [];
  }

  return wash.set ? listSettingFacts(wash.set) : listLabelFacts(wash);
}

function listSettingFacts({ programme, temp, spin }: Setting): MachineFact[] {
  return [
    ['Programme', programme.name],
    ['Temperature', formatTemperature(temp)],
    ...(spin === undefined ? [] : [['Spin', spin ? `${spin} rpm` : 'Off'] as MachineFact]),
    ...(programme.minutes ? [['Time', formatMinutes(programme.minutes)] as MachineFact] : []),
  ];
}

function listLabelFacts(wash: Wash): MachineFact[] {
  const isByHand = !!wash.none || wash.k === 'hand';
  const temperature = formatTemperature(wash.temp ?? 30);

  return [
    ['Wash', isByHand ? 'By hand' : formatSetting(wash).split(' · ')[0]],
    ['Temperature', isByHand ? `Up to ${temperature}` : temperature],
    ...(!isByHand && wash.spin ? [['Spin', `Up to ${wash.spin} rpm`] as MachineFact] : []),
  ];
}

const StageFact = ({ fact: [name, value], isMain }: { fact: MachineFact; isMain?: boolean }) => (
  <div className={cn('flex flex-col-reverse', isMain && 'basis-full')}>
    <dt className="text-[13px] text-muted-foreground">{name}</dt>
    <dd
      className={cn(
        'font-medium tracking-tight tabular-nums [overflow-wrap:anywhere]',
        isMain ? 'text-4xl leading-tight' : 'text-xl leading-7',
      )}
    >
      {value}
    </dd>
  </div>
);

interface WashStageProps {
  wash: Wash;
  items: Item[];
  hasSetting?: boolean;
  children?: ReactNode;
}

export function WashStage({ wash, items, hasSetting = true, children }: WashStageProps) {
  const [main, ...others] = hasSetting ? listMachineFacts(wash) : [];

  return (
    <Stage className="grid gap-4 py-4 lg:pt-0">
      <GarmentPile items={items} max={4} width={320} isBare className="mx-auto h-40 w-full" />
      {main && (
        <dl className="flex flex-wrap gap-x-7 gap-y-2.5">
          <StageFact fact={main} isMain />
          {others.map(fact => (
            <StageFact key={fact[0]} fact={fact} />
          ))}
        </dl>
      )}
      {children}
    </Stage>
  );
}

export const DryerFacts = ({ wash }: { wash: Wash }) => (
  <>
    {listDryerLines(wash).map((line, index) => (
      <Fact key={line} name={index ? '' : 'Dryer'}>
        {line}
      </Fact>
    ))}
  </>
);

const roundKilos = (kilos: number) => String(Math.round(kilos * 10) / 10);

export function OtherFacts({ wash }: { wash: Wash }) {
  const { state } = useApp();
  const extras = wash.tips.filter(tip => !tip.ids).map(tip => tip.text.toLowerCase());
  const drawer = wash.set && state.machine?.drawer.main;

  const detergent = wash.detergent && [
    wash.detergent.replaceAll(' · ', ', '),
    drawer && `drawer ${drawer}`,
    ...extras,
  ];

  const alternative = wash.also ?? wash.both;
  const limit = wash.set?.max;
  const isTooFull = !!limit && wash.kg > limit + 0.01;

  return (
    <>
      {detergent && (
        <Fact name="Detergent" isSmall>
          {detergent.filter(Boolean).join(', ')}
        </Fact>
      )}
      {limit && (
        <Fact name="Weight" isSmall isUrgent={isTooFull}>
          {roundKilos(wash.kg)} of {roundKilos(limit)} kg{isTooFull && ', too full'}
        </Fact>
      )}
      {alternative && (
        <Fact name="Or" isSmall>
          {keepTimesTogether(getSetting(alternative).join(', '))}
        </Fact>
      )}
    </>
  );
}
