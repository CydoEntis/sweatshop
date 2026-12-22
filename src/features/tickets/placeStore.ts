/**
 * Results kept per place key (`loadId`: tracker plus id), never in one shared slot. Each ask has a
 * request number; an answer only lands if its number is still the place's latest, so a slow answer
 * for a place the boss just left can't overwrite, or appear under, any other place.
 */
export type Entry<T> = { req: number; loading: boolean; value?: T; error?: string };
export type Store<T> = Readonly<Record<string, Entry<T>>>;

/** A new ask for a place: what it already holds stays readable until the answer comes. */
export function begin<T>(store: Store<T>, key: string, req: number): Store<T> {
  return { ...store, [key]: { ...store[key], req, loading: true } };
}

/** An answer for a place: dropped unless it is for that place's latest ask. */
export function settle<T>(store: Store<T>, key: string, req: number, answer: { value: T } | { error: string }): Store<T> {
  if (store[key]?.req !== req) return store;
  return { ...store, [key]: { req, loading: false, ...answer } };
}

/** Only what was stored under exactly this place. */
export const read = <T>(store: Store<T>, key: string): Entry<T> | undefined => store[key];
