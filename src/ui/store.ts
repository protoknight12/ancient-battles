/** Saved custom battles: a map of id -> code (see scenarios/custom.ts) in localStorage. */
const KEY = 'abd:custom';

export function codes(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}');
  } catch {
    return {};
  }
}
export const saveCode = (id: string, code: string) => localStorage.setItem(KEY, JSON.stringify({ ...codes(), [id]: code }));
export function removeCode(id: string) {
  const all = codes();
  delete all[id];
  localStorage.setItem(KEY, JSON.stringify(all));
}
