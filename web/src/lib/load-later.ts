import { type ComponentType, createElement, lazy, type ReactNode, useState } from 'react';

export type LoadedLater<Props extends object> = ((props: Props) => ReactNode) & {
  load: () => Promise<unknown>;
  isLoaded: () => boolean;
};

export function loadLater<Name extends string, Props extends object = object>(
  loadFile: () => Promise<Record<Name, ComponentType<Props>>>,
  name: Name,
): LoadedLater<Props> {
  let loaded: ComponentType<Props> | undefined;

  const load = async () => {
    const file: Record<Name, ComponentType<Props>> | undefined = await loadFile();
    if (!file) {
      return new Promise<never>(() => {});
    }

    loaded = file[name];
    return { default: loaded };
  };

  const Waiting = lazy(load);

  const Later = (props: Props) => {
    const [Drawn] = useState<ComponentType<Props>>(() => loaded ?? Waiting);
    return createElement(Drawn, props);
  };

  return Object.assign(Later, { load, isLoaded: () => !!loaded });
}
