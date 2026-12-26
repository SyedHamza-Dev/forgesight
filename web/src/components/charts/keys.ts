/** Keys of a series' bucket minimum and maximum in a chart Point, for the shaded range.
 * In a plain module so server components can build Points too. */
export const minKey = (key: string) => `${key}__min`;
export const maxKey = (key: string) => `${key}__max`;
