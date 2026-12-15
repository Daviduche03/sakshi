/**
 * Visual wallet fingerprint: deterministic identicon derived from the
 * address hash. Same wallet -> same avatar everywhere. Wallets are
 * labelled by their short address (or a sourced reported name) —
 * never by invented names.
 */

export function hashAddress(address: string): number {
  let h = 5381;
  for (let i = 0; i < address.length; i++) {
    h = ((h << 5) + h + address.charCodeAt(i)) >>> 0;
  }
  return h;
}

const IDENTICON_COLORS = ['#38bdf8', '#fbbf24', '#34d399', '#a78bfa', '#fb7185', '#22d3ee', '#f472b6', '#e5e5e5'];

/** 5x5 mirrored identicon cells (15 bits) + color from the address hash. */
export function identicon(address: string): { cells: boolean[]; color: string } {
  const h = hashAddress(address);
  const cells: boolean[] = [];
  for (let i = 0; i < 15; i++) cells.push(((h >> i) & 1) === 1);
  return { cells, color: IDENTICON_COLORS[h % IDENTICON_COLORS.length] };
}
