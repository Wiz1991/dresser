import { Icon } from './Icon.tsx';

const COLORS = { ok: 'var(--good)', warn: 'var(--warn)', bad: 'var(--destructive)' };

export const StateIcon = ({ state }: { state: keyof typeof COLORS }) => (
  <Icon name={state} size={16} stroke={COLORS[state]} />
);
