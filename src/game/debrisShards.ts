import { breakFragmentCount, launchBreakFragment, type BreakEvent } from './obstacleBreak';
import type { Ragdoll } from './ragdoll';
import { hash, roadHeight, type TrackGenerator } from './track';

interface DebrisShard {
  age: number; life: number; x: number; y: number; vx: number; vy: number; radius: number;
}

const CAPACITY = 96;
const SHARDS_PER_BREAK = 10;

/** A bounded subset of the visible fragments can impart impulses to mannequins. */
export class DebrisShards {
  private readonly shards: DebrisShard[] = Array.from({ length: CAPACITY }, () =>
    ({ age: 0, life: 0, x: 0, y: 0, vx: 0, vy: 0, radius: .12 }));
  private cursor = 0;
  private live = 0;

  spawn(event: BreakEvent): void {
    const count = breakFragmentCount(event);
    for (let index = 0; index < Math.min(SHARDS_PER_BREAK, count); index++) {
      const shard = this.shards[this.cursor];
      this.cursor = (this.cursor + 1) % CAPACITY;
      if (shard.age >= shard.life) this.live++;
      const seed = launchBreakFragment(shard, event, index, count);
      shard.radius = .10 + hash(seed + 10) * .07;
    }
  }

  clear(): void {
    for (const shard of this.shards) shard.life = 0;
    this.live = 0;
    this.cursor = 0;
  }

  step(dt: number, road: TrackGenerator, actors: ReadonlyMap<number, Ragdoll>, onHit: (actor: Ragdoll) => void): void {
    if (!this.live) return;
    let live = 0;
    let remaining = this.live;
    for (let i = 0; i < this.shards.length && remaining; i++) {
      const shard = this.shards[i];
      if (shard.age >= shard.life) continue;
      remaining--;
      const fromX = shard.x, fromY = shard.y;
      shard.age += dt;
      shard.vy -= 18 * dt;
      shard.x += shard.vx * dt;
      shard.y += shard.vy * dt;

      if (actors.size && shard.vx ** 2 + shard.vy ** 2 > 2.2 ** 2) {
        for (const actor of actors.values()) {
          const part = actor.debrisContact(fromX, fromY, shard.x, shard.y, shard.radius);
          if (!part) continue;
          actor.hitByDebris({ x: shard.x, y: shard.y, vx: shard.vx, vy: shard.vy,
            angle: Math.atan2(shard.vy, shard.vx) }, part);
          onHit(actor);
          shard.age = shard.life;
          break;
        }
      }
      if (shard.age >= shard.life) continue;
      if (shard.vy < 0 && road.hasRoad(shard.x)) {
        const floor = roadHeight(shard.x) + shard.radius;
        if (shard.y < floor) {
          if (shard.y < floor - .45) { shard.age = shard.life; continue; }
          shard.y = floor;
          shard.vy *= -.23;
          shard.vx *= .68;
        }
      }
      live++;
    }
    this.live = live;
  }
}
