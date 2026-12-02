export const RAGDOLL_PARTS = [
  'torso', 'head', 'leftUpperArm', 'leftForearm', 'rightUpperArm', 'rightForearm',
  'leftThigh', 'leftShin', 'rightThigh', 'rightShin',
] as const;

export type RagdollPartName = typeof RAGDOLL_PARTS[number];

export const RAGDOLL_PART_SHAPES: Record<RagdollPartName, { halfHeight: number; radius: number }> = {
  torso: { halfHeight: .385, radius: .145 },
  head: { halfHeight: 0, radius: .21 },
  leftUpperArm: { halfHeight: .157, radius: .073 },
  leftForearm: { halfHeight: .148, radius: .067 },
  rightUpperArm: { halfHeight: .157, radius: .073 },
  rightForearm: { halfHeight: .148, radius: .067 },
  leftThigh: { halfHeight: .149, radius: .086 },
  leftShin: { halfHeight: .159, radius: .086 },
  rightThigh: { halfHeight: .149, radius: .086 },
  rightShin: { halfHeight: .159, radius: .086 },
};
