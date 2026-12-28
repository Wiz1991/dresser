import { useApp } from '../../lib/store.tsx';
import { LikedLooks } from './LikedLooks.tsx';
import { LikeToWear } from './LikeToWear.tsx';

export function StyleStep() {
  const { state } = useApp();

  return (
    <div className="grid gap-8">
      <LikeToWear key={state.settings.look.note} />
      <LikedLooks />
    </div>
  );
}
