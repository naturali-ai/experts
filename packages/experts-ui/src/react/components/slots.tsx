'use client';

import type { ComponentType } from 'react';
import { ScreenBoundary } from './ScreenBoundary.js';

type Contained = WeakMap<object, object>;

// By part, then by its slot's default: a part keeps one identity across renders.
const cache = new WeakMap<object, Contained>();
const contained = new WeakSet<object>();

/** `Own`, with `Default` in its place once it throws. */
const contain = <P extends object>(
  Own: ComponentType<P>,
  Default: ComponentType<P>,
): ComponentType<P> => {
  if (Own === Default || contained.has(Own)) return Own;
  let byDefault = cache.get(Own);
  if (!byDefault) cache.set(Own, (byDefault = new WeakMap()));
  const known = byDefault.get(Default);
  if (known) return known as ComponentType<P>;
  const Contained = (props: P) => (
    <ScreenBoundary fallback={() => <Default {...props} />}>
      <Own {...props} />
    </ScreenBoundary>
  );
  byDefault.set(Default, Contained);
  contained.add(Contained);
  return Contained;
};

type AnyPart = ComponentType<Record<string, unknown>>;

// A component is a function, a class or the object `memo` and `lazy` answer.
const isPart = (value: unknown): value is AnyPart =>
  typeof value === 'function' || (typeof value === 'object' && value !== null);

/**
 * `defaults` with the project's `own` parts over them, each contained: the
 * one way a component the project supplies gets into a slot.
 */
export const fillSlots = <S extends object>(defaults: S, own?: Partial<S>): S => {
  const parts = new Map<string, unknown>(Object.entries(defaults));
  for (const [slot, Own] of Object.entries(own ?? {})) {
    const Default = parts.get(slot);
    parts.set(slot, isPart(Own) && isPart(Default) ? contain(Own, Default) : Own);
  }
  return Object.fromEntries(parts) as S;
};
