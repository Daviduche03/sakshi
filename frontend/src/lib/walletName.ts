/**
 * Human-readable wallet identity: deterministic codename + identicon
 * derived from the address hash. Same wallet -> same name/avatar
 * everywhere, no external service involved. Reported names (from web
 * sources) always take precedence over codenames in the UI.
 */

const ADJECTIVES = [
  'Amber', 'Brave', 'Calm', 'Crimson', 'Dusty', 'Eager', 'Frosty', 'Gentle',
  'Hollow', 'Iron', 'Jade', 'Keen', 'Lunar', 'Misty', 'Noble', 'Onyx',
  'Proud', 'Quiet', 'Rapid', 'Silent', 'Silver', 'Steady', 'Tiny', 'Vivid',
];
const ANIMALS = [
  'Falcon', 'Badger', 'Heron', 'Viper', 'Otter', 'Lynx', 'Crane', 'Stoat',
  'Ibis', 'Cobra', 'Finch', 'Newt', 'Raven', 'Kite', 'Toad', 'Mole',
  'Hare', 'Moth', 'Wren', 'Orca', 'Lemur', 'Quail', 'Sable', 'Tern',
];

export function hashAddress(address: string): number {
  let h = 5381;
  for (let i = 0; i < address.length; i++) {
    h = ((h << 5) + h + address.charCodeAt(i)) >>> 0;
  }
  return h;
}

export function walletCodename(address: string): string {
  const h = hashAddress(address);
  const adj = ADJECTIVES[h % ADJECTIVES.length];
  const animal = ANIMALS[Math.floor(h / 24) % ANIMALS.length];
  return `${adj} ${animal}`;
}

const IDENTICON_COLORS = ['#38bdf8', '#fbbf24', '#34d399', '#a78bfa', '#fb7185', '#22d3ee', '#f472b6', '#e5e5e5'];

/** 5x5 mirrored identicon cells (15 bits) + color from the address hash. */
export function identicon(address: string): { cells: boolean[]; color: string } {
  const h = hashAddress(address);
  const cells: boolean[] = [];
  for (let i = 0; i < 15; i++) cells.push(((h >> i) & 1) === 1);
  return { cells, color: IDENTICON_COLORS[h % IDENTICON_COLORS.length] };
}
