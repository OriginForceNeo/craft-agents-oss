/**
 * 助手设定页读数选择器纯函数单测。
 *
 * 核心回归（隔离配置下「技能 0 vs 侧栏 52」）：
 * 技能数必须取 dashboard_summary.installed_skills（已装全局技能），
 * 而不是 growth_dashboard.count（当前 profile 有运行态 state 的技能）。
 * 隔离空 profile 下 growth=0，但已装技能是全局目录数，不应被压成 0。
 */
import { describe, test, expect } from 'bun:test'
import { selectAssistantCounts, selectAutomationProjection } from '../assistant-counts'

describe('selectAssistantCounts —— 技能口径', () => {
  test('installed_skills 优先于 growth 运行态计数（回归：空 profile 也显示已装数）', () => {
    const c = selectAssistantCounts({
      summary: { installed_skills: 52 },
      growth: { count: 0 },
    })
    expect(c.skillCount).toBe(52)
  })

  test('installed_skills 显式为 0 时不回退到 growth（0 是有效读数）', () => {
    const c = selectAssistantCounts({
      summary: { installed_skills: 0 },
      growth: { count: 7 },
    })
    expect(c.skillCount).toBe(0)
  })

  test('老引擎缺 installed_skills 时依次回退 active_skills、growth.count', () => {
    expect(selectAssistantCounts({ summary: { active_skills: 3 }, growth: { count: 9 } }).skillCount).toBe(3)
    expect(selectAssistantCounts({ summary: {}, growth: { count: 9 } }).skillCount).toBe(9)
  })

  test('summary/growth 都缺时安全降级为 0', () => {
    expect(selectAssistantCounts({}).skillCount).toBe(0)
    expect(selectAssistantCounts({ summary: null, growth: null }).skillCount).toBe(0)
  })
})

describe('selectAssistantCounts —— 记忆口径', () => {
  test('L1+L2+L3 求和，semantic 支持 count/total_facts/triples 字段名', () => {
    const c = selectAssistantCounts({
      memory: {
        stats: {
          working: { count: 2 },
          episodic: { count: 5 },
          semantic: { total_facts: 9 },
        },
      },
    })
    expect(c.memoryCount).toBe(16)

    const c2 = selectAssistantCounts({
      memory: { stats: { semantic: { triples: 4 } } },
    })
    expect(c2.memoryCount).toBe(4)

    const c3 = selectAssistantCounts({
      memory: { stats: { semantic: { count: 1 } } },
    })
    expect(c3.memoryCount).toBe(1)
  })

  test('今日新增只计 L1+L2，L3 无写入时间不计', () => {
    const c = selectAssistantCounts({
      memory: {
        added_today: { working: 1, episodic: 3, semantic: 99 },
        stats: {},
      },
    })
    expect(c.addedToday).toBe(4)
  })

  test('stats 缺失时记忆为 0，不抛错', () => {
    expect(selectAssistantCounts({ memory: {} }).memoryCount).toBe(0)
    expect(selectAssistantCounts({ memory: null }).memoryCount).toBe(0)
  })
})

describe('selectAssistantCounts —— 自动化口径', () => {
  test('只统计 automation 为非空对象的习惯', () => {
    const c = selectAssistantCounts({
      automation: {
        items: [
          { automation: { enabled: true, cron: '0 9 * * *' } },
          { automation: {} },
          { automation: null },
          {},
        ],
      },
    })
    expect(c.automCount).toBe(1)
  })

  test('items 缺失时为 0', () => {
    expect(selectAssistantCounts({ automation: {} }).automCount).toBe(0)
    expect(selectAssistantCounts({ automation: null }).automCount).toBe(0)
  })
})

describe('selectAutomationProjection —— 助手页与自动化页签共用口径', () => {
  test('空 automation 外壳不计；启用数排除显式 enabled:false', () => {
    const p = selectAutomationProjection({
      items: [
        { habit_id: 'a', automation: { enabled: true, cron: '0 9 * * *' } },
        { habit_id: 'b', automation: { enabled: false, cron: '0 21 * * *' } },
        { habit_id: 'c', automation: {} },
        { habit_id: 'd', automation: null },
        { habit_id: 'e' },
      ],
    })
    expect(p.items.map((i) => i.habit_id)).toEqual(['a', 'b'])
    expect(p.enabledCount).toBe(1)
  })

  test('缺省 enabled 视为启用（与自动化页签 enabled !== false 一致）', () => {
    const p = selectAutomationProjection({
      items: [{ automation: { cron: '0 9 * * *' } }],
    })
    expect(p.items).toHaveLength(1)
    expect(p.enabledCount).toBe(1)
  })

  test('null/undefined 载荷安全降级为空投影', () => {
    expect(selectAutomationProjection(null)).toEqual({ items: [], enabledCount: 0 })
    expect(selectAutomationProjection(undefined)).toEqual({ items: [], enabledCount: 0 })
    expect(selectAutomationProjection({})).toEqual({ items: [], enabledCount: 0 })
  })

  // 回归：useMcpTool 已解析为 {ok,items}，自动化页签曾对其二次 extractMcpJson，
  // 因缺传输层 success 字段得到 null，导致「有自动化却显示 0 项」。
  test('直接消费已解析载荷（不要求 success 信封）', () => {
    const parsed = {
      ok: true,
      items: [{ habit_id: 'daily-review', automation: { enabled: true } }],
    }
    const p = selectAutomationProjection(parsed)
    expect(p.items).toHaveLength(1)
    expect(p.enabledCount).toBe(1)
  })
})

describe('selectAssistantCounts —— 会话与陪伴', () => {
  test('透传 sessions_total / companion_days / companion_since', () => {
    const c = selectAssistantCounts({
      summary: { sessions_total: 18, companion_days: 43, companion_since: '2026-11-21' },
    })
    expect(c.sessionsTotal).toBe(18)
    expect(c.companionDays).toBe(43)
    expect(c.companionSince).toBe('2026-11-21')
  })

  test('隔离空配置缺字段时为 0/null（不编造）', () => {
    const c = selectAssistantCounts({ summary: {} })
    expect(c.sessionsTotal).toBe(0)
    expect(c.companionDays).toBe(0)
    expect(c.companionSince).toBeNull()
  })
})
