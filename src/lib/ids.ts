import { ulid } from 'ulid'

/**
 * Ids are generated on the client, not the server.
 *
 * This is what lets two offline devices both create invoices with no chance of
 * collision and no coordination -- a ULID carries a millisecond timestamp plus
 * 80 bits of randomness, and sorts lexicographically by creation time, so
 * "order by id" is "order by when it happened" without an index.
 */
export function newId(): string {
  return ulid()
}

/** The creation time embedded in a ULID, as epoch millis. */
export function idTime(id: string): number {
  const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'
  let t = 0
  for (const ch of id.slice(0, 10)) t = t * 32 + CROCKFORD.indexOf(ch)
  return t
}
