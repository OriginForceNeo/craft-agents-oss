import { describe, expect, test } from 'bun:test'
import { isZenSkillWriteToolCall } from '../rpc/zenskill-broadcast'

describe('isZenSkillWriteToolCall', () => {
  test('user_profile 仅 update/set 视为写操作', () => {
    expect(isZenSkillWriteToolCall('user_profile', { action: 'get' })).toBe(false)
    expect(isZenSkillWriteToolCall('user_profile', {})).toBe(false)
    expect(isZenSkillWriteToolCall('user_profile', { action: 'update', display_name: 'A' })).toBe(true)
    expect(isZenSkillWriteToolCall('user_profile', { action: ' SET ' })).toBe(true)
  })

  test('assistant_profile 仅 update/set 视为写操作', () => {
    expect(isZenSkillWriteToolCall('assistant_profile', { action: 'get' })).toBe(false)
    expect(isZenSkillWriteToolCall('assistant_profile', {})).toBe(false)
    expect(isZenSkillWriteToolCall('assistant_profile', { action: 'update', display_name: '小翼' })).toBe(true)
    expect(isZenSkillWriteToolCall('assistant_profile', { action: ' SET ' })).toBe(true)
  })

  test('既有写工具分类保持不变', () => {
    expect(isZenSkillWriteToolCall('gtd_capture', {})).toBe(true)
    expect(isZenSkillWriteToolCall('gtd_inbox_list', {})).toBe(false)
    expect(isZenSkillWriteToolCall('memory_list', {})).toBe(false)
  })
})
