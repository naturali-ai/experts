import { createContext } from 'react';

/** Where an occurrence sits in the chat: its message's index, then its offset in the message. */
export type InlinePosition = readonly [message: number, offset: number];

type Claim = { position: InlinePosition; element: HTMLElement | null };

const before = (a: InlinePosition, b: InlinePosition) => (a[0] === b[0] ? a[1] < b[1] : a[0] < b[0]);

/**
 * The inline views of one chat. Each link alone in its paragraph claims its
 * view and params (`key`) at its place; the first place owns the component,
 * every other one is a chip that scrolls to it.
 */
export class InlineRegistry {
  private readonly claims = new Map<string, Map<symbol, Claim>>();
  private readonly listeners = new Set<() => void>();

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  private changed() {
    for (const listener of this.listeners) listener();
  }

  /** Claims `key` for `id` at `position`; the returned function gives it up. */
  claim(key: string, id: symbol, position: InlinePosition): () => void {
    const claims = this.claims.get(key) ?? new Map<symbol, Claim>();
    this.claims.set(key, claims);
    claims.set(id, { position, element: claims.get(id)?.element ?? null });
    this.changed();
    return () => {
      claims.delete(id);
      if (claims.size === 0 && this.claims.get(key) === claims) this.claims.delete(key);
      this.changed();
    };
  }

  /** The claim that renders `key`'s component: the first in the chat. */
  owner(key: string): symbol | null {
    let first: [symbol, Claim] | null = null;
    for (const entry of this.claims.get(key) ?? []) {
      if (!first || before(entry[1].position, first[1].position)) first = entry;
    }
    return first?.[0] ?? null;
  }

  /** Records where `id`'s occurrence of `key` is drawn. */
  place(key: string, id: symbol, element: HTMLElement | null) {
    const claim = this.claims.get(key)?.get(id);
    if (claim) claim.element = element;
  }

  /** Where `key`'s component is drawn; `null` while no occurrence renders it. */
  target(key: string): HTMLElement | null {
    const owner = this.owner(key);
    return owner ? (this.claims.get(key)?.get(owner)?.element ?? null) : null;
  }
}

/** The chat's inline views; without one, every link alone in its paragraph renders its view. */
export const InlineViewsContext = createContext<InlineRegistry | null>(null);

/** The index of the message being rendered in its chat. */
export const MessagePositionContext = createContext(0);

/** Inside the occurrence that owns a view's component: its chip opens the view, not itself. */
export const InlineOwnerContext = createContext(false);
