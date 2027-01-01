import { describe, expect, test } from 'bun:test'
import {
  avatarInitial,
  avatarText,
  isImageAvatar,
  normalizeUserProfile,
} from '../user-profile'

describe('user-profile —— 用户域 P0 展示契约', () => {
  test('空档案归一化后字段全空、energy 为 null（不造假数据）', () => {
    expect(normalizeUserProfile(undefined)).toEqual({
      display_name: '',
      role: '',
      location: '',
      mbti: '',
      focus: '',
      energy: null,
      avatar: '',
    })
  })

  test('energy 越界夹到 0-100 且取整；非法值回落 null', () => {
    expect(normalizeUserProfile({ energy: 120 }).energy).toBe(100)
    expect(normalizeUserProfile({ energy: -5 }).energy).toBe(0)
    expect(normalizeUserProfile({ energy: 72.6 }).energy).toBe(73)
    expect(normalizeUserProfile({ energy: null }).energy).toBeNull()
    expect(normalizeUserProfile({ energy: Number.NaN }).energy).toBeNull()
  })

  test('非字符串字段不泄漏到展示层', () => {
    const raw = { display_name: 123 as unknown as string, focus: null as unknown as string }
    const profile = normalizeUserProfile(raw)
    expect(profile.display_name).toBe('')
    expect(profile.focus).toBe('')
  })

  test('头像 URL 与 emoji 分流', () => {
    expect(isImageAvatar('https://example.com/a.png')).toBe(true)
    expect(isImageAvatar('data:image/png;base64,xxx')).toBe(true)
    expect(isImageAvatar('🦉')).toBe(false)
    expect(isImageAvatar('')).toBe(false)
  })

  test('占位字取称呼首字符；长文本头像取首字符', () => {
    expect(avatarInitial('Hector')).toBe('H')
    expect(avatarInitial('主人')).toBe('主')
    expect(avatarInitial('')).toBe('')
    expect(avatarText('🦉')).toBe('🦉')
    expect(avatarText('a-very-long-avatar-text')).toBe('a')
  })
})
