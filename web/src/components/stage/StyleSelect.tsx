import { type Choice, ChoiceSelect } from '../ui/select.tsx';
import { type Stage, type StyleChoice, showStyle } from './stage.ts';

interface StyleSelectProps {
  stage: Stage;
  onChoose: () => void;
  isBig?: boolean;
}

const toOptions = (choices: StyleChoice[]) => choices.map(({ key, label }): Choice => [key, label]);

export function StyleSelect({ stage, onChoose, isBig }: StyleSelectProps) {
  const { plans, styles, chosen } = stage;
  const options = plans.length ? { groups: listGroups(stage) } : { options: toOptions(styles) };

  return (
    <ChoiceSelect
      {...options}
      isBig={isBig}
      align="start"
      aria-label="Style"
      className="max-w-full min-w-0"
      value={chosen.key}
      onChange={key => {
        onChoose();
        showStyle(stage, key);
      }}
    />
  );
}

const listGroups = ({ plans, styles }: Stage) =>
  [
    ['Today', toOptions(plans)],
    ['Styles', toOptions(styles)],
  ] as const;
