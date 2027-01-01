/**
 * 用户域（画像）P0 的数据契约与展示辅助。
 *
 * 真源：后端 MCP `user_profile`（落盘 ~/.zenskill/profiles/<profile>/user.md）。
 * 画像页「状态」卡与侧栏底部用户块都经这里归一化，避免两处各自猜字段。
 */

export interface UserProfileFields {
  display_name: string
  role: string
  location: string
  mbti: string
  focus: string
  energy: number | null
  avatar: string
}

export interface UserProfilePayload {
  success?: boolean
  exists?: boolean
  profile?: Partial<UserProfileFields> | null
  updated_at?: string | null
  path?: string
  sha256?: string | null
  error?: string
}

export const EMPTY_USER_PROFILE: UserProfileFields = {
  display_name: '',
  role: '',
  location: '',
  mbti: '',
  focus: '',
  energy: null,
  avatar: '',
}

export function normalizeUserProfile(raw?: Partial<UserProfileFields> | null): UserProfileFields {
  const pick = (key: keyof UserProfileFields): string => {
    const value = raw?.[key]
    return typeof value === 'string' ? value : ''
  }
  const energyRaw = raw?.energy
  const energy = typeof energyRaw === 'number' && Number.isFinite(energyRaw)
    ? Math.min(100, Math.max(0, Math.round(energyRaw)))
    : null
  return {
    display_name: pick('display_name'),
    role: pick('role'),
    location: pick('location'),
    mbti: pick('mbti'),
    focus: pick('focus'),
    energy,
    avatar: pick('avatar'),
  }
}

export function isImageAvatar(avatar?: string): boolean {
  const value = (avatar ?? '').trim()
  if (!value) return false
  return /^(https?:\/\/|data:image\/|file:\/\/|\/)/i.test(value)
}

/** 无图头像占位字：取称呼首字符；空称呼返回空串（由组件决定图标空态）。 */
export function avatarInitial(displayName?: string): string {
  const chars = Array.from((displayName ?? '').trim())
  return chars[0] ?? ''
}

/** 文本型虚拟形象（emoji / 短字）直接展示；过长文本取首字符。 */
export function avatarText(avatar?: string): string {
  const value = (avatar ?? '').trim()
  if (!value) return ''
  const chars = Array.from(value)
  return chars.length <= 8 ? value : chars[0]
}
