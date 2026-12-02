export const RAGDOLL_PARTS = [
  'torso', 'head', 'leftUpperArm', 'leftForearm', 'rightUpperArm', 'rightForearm',
  'leftThigh', 'leftShin', 'rightThigh', 'rightShin',
] as const;

export type RagdollPartName = typeof RAGDOLL_PARTS[number];
