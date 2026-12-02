import { hash, type HazardKind } from './track';

export interface BreakEvent {
  serial: number; hazardId: string; kind: HazardKind | 'police';
  x: number; y: number; speed: number; source: 'ram' | 'weapon'; age: number;
}

export function breakFragmentCount(event: BreakEvent, lowGraphics = false): number {
  const count = event.kind === 'police' ? 26 : event.source === 'weapon' ? 24
    : event.kind === 'drone' ? 16 : event.kind === 'pulse' ? 18 : 14;
  return lowGraphics ? Math.ceil(count / 3) : count;
}

interface FragmentMotion { age: number; life: number; x: number; y: number; vx: number; vy: number }

/** Give gameplay shards and their cosmetic counterparts the same launch. */
export function launchBreakFragment(piece: FragmentMotion, event: BreakEvent, index: number, count: number): number {
  const seed = event.serial * 137 + index * 11;
  piece.age = 0;
  piece.life = 1.5 + hash(seed + 1) * .9;
  piece.x = event.x + (hash(seed + 2) - .5) * .8;
  piece.y = event.y + (hash(seed + 3) - .5) * .85;
  if (event.source === 'weapon') {
    const angle = index / count * Math.PI * 2 + (hash(seed + 5) - .5) * .35;
    const impulse = 6 + hash(seed + 6) * 8;
    piece.vx = event.speed * .12 + Math.cos(angle) * impulse;
    piece.vy = 3 + Math.sin(angle) * impulse;
  } else {
    piece.vx = Math.max(0, event.speed) * .62 + 3 + hash(seed + 5) * 7;
    piece.vy = 2.5 + hash(seed + 6) * 5;
  }
  return seed;
}
