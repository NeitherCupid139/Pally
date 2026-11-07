// Extracted from oneworks-ai/avatar src/InteractiveAvatar.tsx (MIT) — bake-time only.
export interface AvatarViewState {
  readonly pitch: number
  readonly positionX: number
  readonly positionY: number
  readonly roll: number
  readonly scale: number
  readonly yaw: number
}

export const DEFAULT_AVATAR_VIEW_STATE: AvatarViewState = {
  pitch: 0,
  positionX: 0,
  positionY: 0,
  roll: 0,
  scale: 1.28,
  yaw: 0
}
