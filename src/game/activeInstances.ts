import type { BufferAttribute } from 'three';

/** The live instances are packed at the front of each reusable buffer. */
export function uploadActiveInstances(attribute: BufferAttribute, count: number): void {
  attribute.clearUpdateRanges();
  attribute.addUpdateRange(0, count * attribute.itemSize);
  attribute.needsUpdate = true;
}
