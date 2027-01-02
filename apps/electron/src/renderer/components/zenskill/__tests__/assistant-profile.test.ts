import { describe, expect, test } from 'bun:test'
import {
  EMPTY_ASSISTANT_PROFILE,
  joinProfileLines,
  normalizeAssistantProfile,
  splitProfileLines,
} from '../assistant-profile'

describe('assistant-profile —— 助手域 P0 展示契约', () => {
  test('空档案归一化后字段全空（不造假数据）', () => {
    expect(normalizeAssistantProfile(undefined)).toEqual(EMPTY_ASSISTANT_PROFILE)
    expect(normalizeAssistantProfile(null)).toEqual(EMPTY_ASSISTANT_PROFILE)
  })

  test('列表字段过滤非字符串、空白项并 trim', () => {
    const raw = {
      display_name: '小翼',
      role: '常驻助手',
      avatar: '🦉',
      values: ['  先说结论  ', '', 123 as unknown as string, '不编造'],
      communication_style: '不是数组' as unknown as string[],
      boundaries: null as unknown as string[],
      relationship: ['称呼：你', '  '],
    }
    expect(normalizeAssistantProfile(raw)).toEqual({
      display_name: '小翼',
      role: '常驻助手',
      avatar: '🦉',
      values: ['先说结论', '不编造'],
      communication_style: [],
      boundaries: [],
      relationship: ['称呼：你'],
    })
  })

  test('非字符串标量字段不泄漏到展示层', () => {
    const raw = {
      display_name: 123 as unknown as string,
      role: null as unknown as string,
      avatar: {} as unknown as string,
    }
    const profile = normalizeAssistantProfile(raw)
    expect(profile.display_name).toBe('')
    expect(profile.role).toBe('')
    expect(profile.avatar).toBe('')
  })

  test('多行文本拆分与拼接保持一行一条', () => {
    expect(splitProfileLines('  第一条 \n\n第二条\r\n  ')).toEqual(['第一条', '第二条'])
    expect(splitProfileLines('  \n ')).toEqual([])
    expect(joinProfileLines(['第一条', '第二条'])).toBe('第一条\n第二条')
  })
})
