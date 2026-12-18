/**
 * OP.GG names a patch by the client's number (16.24); the page shows the official one (26.24),
 * like 版本改动. A number that is already official is kept.
 */
export function officialPatch(patch: string) {
  const [major, ...rest] = patch.split('.')
  return /^\d+$/.test(major) && Number(major) < 20 && rest.length
    ? [Number(major) + 10, ...rest].join('.')
    : patch
}
