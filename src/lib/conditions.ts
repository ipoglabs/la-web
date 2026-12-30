/** The one Condition scale, used by every post form and search filter.
 *  The values are what posts store; only the labels are free to change. */
export const CONDITIONS: [string, string][] = [
  ["new", "Brand new"],
  ["like-new", "Like new"],
  ["lightly-used", "Lightly used"],
  ["used", "Well used"],
  ["heavily-used", "Heavily used"],
];

export const CONDITION_FILTER_OPTIONS = CONDITIONS.map(([value, label]) => ({ label, value }));
