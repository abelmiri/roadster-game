import type { BodyPose } from '../game/physics';
import type { DriveState } from './protocol';

export const DRIVE_INTERVAL_MS = 50;
const BASE_DELAY = 120;
const MAX_DELAY = 250;
const PREDICTION_LIMIT = 160;
const CORRECTION_TIME = 160;

interface DriveSample { at: number; drive: DriveState }

const angleDelta = (from: number, to: number): number =>
  Math.atan2(Math.sin(to - from), Math.cos(to - from));

function blendPose(from: BodyPose, to: BodyPose, fraction: number): BodyPose {
  return {
    x: from.x + (to.x - from.x) * fraction,
    y: from.y + (to.y - from.y) * fraction,
    angle: from.angle + angleDelta(from.angle, to.angle) * fraction,
  };
}

const poses = (drive: DriveState): [BodyPose, BodyPose, BodyPose] =>
  [drive.car, ...drive.wheels];

export class RemoteDrive {
  private readonly samples: DriveSample[] = [];
  private delay = BASE_DELAY;
  private playhead = -Infinity;
  private renderedAt = -Infinity;
  private stopped = false;
  private readonly corrections = Array.from({ length: 3 }, () => ({
    offset: { x: 0, y: 0, angle: 0 },
    velocity: { x: 0, y: 0, angle: 0 },
  }));

  constructor(drive: DriveState, at: number) {
    this.samples.push({ drive, at });
  }

  push(drive: DriveState, at: number): void {
    const newest = this.samples[this.samples.length - 1];
    const gap = at - newest.at;
    if (gap < 0 || this.stopped || newest.drive.crashed) return;
    const before = at - this.renderedAt < MAX_DELAY ? this.target(this.playhead) : undefined;
    if (gap < DRIVE_INTERVAL_MS / 2 && !drive.crashed) {
      // WebSocket can deliver queued updates in a burst. Avoid compressing
      // several frames of motion into a near-zero interval.
      newest.drive = drive;
    } else {
      this.samples.push({ drive, at });
      if (this.samples.length > 32) this.samples.shift();
      this.delay = Math.max(BASE_DELAY, this.delay - gap * 0.12, Math.min(MAX_DELAY, gap + DRIVE_INTERVAL_MS));
    }
    if (before) this.reconcile(before);
  }

  stop(): void {
    if (this.stopped) return;
    const before = this.target(this.playhead);
    this.stopped = true;
    this.reconcile(before);
  }

  sample(now: number): DriveState {
    const elapsed = Math.max(0, now - this.renderedAt);
    const desired = now - this.delay;
    // Adjust playback speed gradually as the buffer grows or shrinks.
    this.playhead = Number.isFinite(this.playhead)
      ? Math.min(this.playhead + elapsed * 1.2, Math.max(desired, this.playhead + elapsed * 0.8))
      : desired;
    this.renderedAt = now;
    const drive = this.target(this.playhead);
    const time = Math.min(elapsed, CORRECTION_TIME * 10) / CORRECTION_TIME;
    const decay = Math.exp(-time);
    const [car, rear, front] = poses(drive).map((pose, index) => {
      const { offset, velocity } = this.corrections[index];
      const result = { ...pose };
      for (const axis of ['x', 'y', 'angle'] as const) {
        const slope = offset[axis] + velocity[axis];
        offset[axis] = (offset[axis] + slope * time) * decay;
        velocity[axis] = (velocity[axis] - slope * time) * decay;
        result[axis] += offset[axis];
      }
      return result;
    });
    return { ...drive, car, wheels: [rear, front] };
  }

  private reconcile(before: DriveState): void {
    const after = poses(this.target(this.playhead));
    // Preserve the displayed pose if a packet changes a prediction already
    // on screen. The correction fades out with a critically damped spring.
    poses(before).forEach((pose, index) => {
      const target = after[index];
      const { offset } = this.corrections[index];
      offset.x += pose.x - target.x;
      offset.y += pose.y - target.y;
      offset.angle += angleDelta(target.angle, pose.angle);
    });
  }

  private target(at: number): DriveState {
    const first = this.samples[0];
    if (at <= first.at) return first.drive;
    for (let index = 1; index < this.samples.length; index++) {
      const current = this.samples[index];
      if (at >= current.at) continue;
      const previous = this.samples[index - 1];
      const fraction = (at - previous.at) / (current.at - previous.at);
      return {
        car: blendPose(previous.drive.car, current.drive.car, fraction),
        wheels: [
          blendPose(previous.drive.wheels[0], current.drive.wheels[0], fraction),
          blendPose(previous.drive.wheels[1], current.drive.wheels[1], fraction),
        ],
        distance: previous.drive.distance + (current.drive.distance - previous.drive.distance) * fraction,
        crashed: previous.drive.crashed,
      };
    }
    const latest = this.samples[this.samples.length - 1];
    const previous = this.samples[this.samples.length - 2];
    if (!previous || latest.drive.crashed || this.stopped) return latest.drive;
    const gap = latest.at - previous.at;
    if (gap > MAX_DELAY) return latest.drive;
    // Continue along the last segment, gradually reducing speed to zero.
    const t = Math.min(1, (at - latest.at) / PREDICTION_LIMIT);
    const fraction = PREDICTION_LIMIT * (t - t * t / 2) / Math.max(gap, DRIVE_INTERVAL_MS);
    const from = previous.drive;
    const to = latest.drive;
    const car = blendPose(to.car, from.car, -fraction);
    const turn = car.angle - to.car.angle;
    const cos = Math.cos(turn);
    const sin = Math.sin(turn);
    const wheel = (index: 0 | 1): BodyPose => {
      const current = to.wheels[index];
      const x = current.x - to.car.x;
      const y = current.y - to.car.y;
      return {
        x: car.x + x * cos - y * sin,
        y: car.y + x * sin + y * cos,
        angle: current.angle + angleDelta(from.wheels[index].angle, current.angle) * fraction,
      };
    };
    return {
      ...to, car, wheels: [wheel(0), wheel(1)],
    };
  }
}
