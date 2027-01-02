/**
 * 助手设定页「资产四格 + 身份卡摘要」的读数选择器（纯函数）。
 *
 * 口径纪律（2027-01 计数归零排查）：
 * - **技能数 = 已安装技能**：优先 `dashboard_summary.installed_skills`
 *   （与侧栏 `getSkills`、总览页 `ZenSkillOverview` 同源；引擎只数真实技能
 *   目录，跳过软链，见 `registry._count_installed_skills`）。
 *   老引擎没有该字段时，依次回退 `active_skills`（运行态技能）、
 *   `growth_dashboard.count`（有 state 的成长技能）。**不能**在新引擎下用
 *   growth count 当主口径——隔离空 profile 没有运行态 state，恒为 0，
 *   而侧栏已装技能是全局目录数。
 * - **记忆数**：L1 working + L2 episodic + L3 semantic；semantic 字段在不同
 *   版本里叫 `count` / `total_facts` / `triples`，逐个兜底。
 * - **自动化数**：只统计 `automation` 为非空对象的习惯（空壳不计）。
 * - **会话/陪伴**：来自 `dashboard_summary`，引擎侧已按配置目录解析会话
 *   索引（隔离配置不泄漏宿主 home）；缺省为 0，而不是把「读不到」伪装成 0
 *   的调用方——加载中由组件用 loading 标志显示「…」。
 */

export interface AssistantSummaryLike {
  installed_skills?: number | null
  active_skills?: number | null
  sessions_total?: number | null
  today_sessions?: number | null
  companion_days?: number | null
  companion_since?: string | null
}

export interface AssistantGrowthLike {
  count?: number | null
}

export interface AssistantMemoryStatsLike {
  working?: { count?: number | null } | null
  episodic?: { count?: number | null } | null
  // semantic 各版本字段名不同（count/total_facts/triples），且页面侧是宽松记录
  semantic?: Record<string, unknown> | null
}

export interface AssistantMemoryLike {
  stats?: AssistantMemoryStatsLike | null
  added_today?: {
    working?: number | null
    episodic?: number | null
    semantic?: number | null
  } | null
}

export interface AutomationHabitLike {
  habit_id?: string
  title?: string
  automation?: Record<string, unknown> | null
  matcher_id?: string
}

/** @deprecated 用 {@link AutomationHabitLike}；保留别名兼容既有引用。 */
export type AssistantAutomationItemLike = AutomationHabitLike

export interface AssistantAutomationLike {
  items?: AutomationHabitLike[] | null
}

export interface AutomationProjection {
  /** 带非空 automation 配置的习惯（空壳不计） */
  items: AutomationHabitLike[]
  /** 其中未显式 `enabled: false` 的数量（缺省视为启用） */
  enabledCount: number
}

export interface AssistantCountsInput {
  summary?: AssistantSummaryLike | null
  growth?: AssistantGrowthLike | null
  memory?: AssistantMemoryLike | null
  automation?: AssistantAutomationLike | null
}

export interface AssistantCounts {
  /** 已安装技能数（与侧栏/总览同口径） */
  skillCount: number
  /** 记忆总条数（L1+L2+L3） */
  memoryCount: number
  /** 今日新增记忆（L1+L2；L3 无写入时间，不计） */
  addedToday: number
  /** 带非空 automation 配置的习惯数 */
  automCount: number
  /** 会话总段数 */
  sessionsTotal: number
  /** 陪伴天数（首段会话至今） */
  companionDays: number
  /** 陪伴起始日期（YYYY-MM-DD），无会话时为 null */
  companionSince: string | null
}

function asNumber(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}

/** semantic 三元组数在不同后端版本下的字段名兜底。 */
function semanticCount(stats: Record<string, unknown> | null | undefined): number {
  if (!stats) return 0
  const pick = (key: string): number | undefined => {
    const v = stats[key]
    return typeof v === 'number' && Number.isFinite(v) ? v : undefined
  }
  return pick('count') ?? pick('total_facts') ?? pick('triples') ?? 0
}

/**
 * 从 `habit_automation(list)` 的已解析载荷中投影自动化习惯。
 *
 * 口径与自动化页签（AssistantAutomationPage）完全一致：
 * - 只保留 `automation` 为非空对象的习惯（空 `{}` / null 是「未配置」，不计）；
 * - 启用数 = 未显式 `enabled: false` 的条目（缺省视为启用）。
 *
 * 注意：入参必须是 `useMcpTool` 已经解析过的引擎载荷 `{ ok, items }`，
 * 不要再对它调用 `extractMcpJson`——解析后的对象没有传输层 `success` 字段，
 * 二次提取会得到 null（曾导致自动化页签恒为 0 项）。
 */
export function selectAutomationProjection(
  data: AssistantAutomationLike | null | undefined,
): AutomationProjection {
  const items = (data?.items ?? []).filter((item) => {
    const cfg = item?.automation
    return Boolean(cfg) && Object.keys(cfg as Record<string, unknown>).length > 0
  })
  const enabledCount = items.filter(
    (item) => item.automation?.enabled !== false,
  ).length
  return { items, enabledCount }
}

/**
 * 从四个 MCP 工具载荷计算助手页展示计数。
 * 任意载荷为 null/undefined 都安全降级为 0（加载态「…」由调用方另行判断）。
 */
export function selectAssistantCounts(input: AssistantCountsInput): AssistantCounts {
  const summary = input.summary ?? null
  const memory = input.memory ?? null
  const automation = input.automation ?? null

  const stats = memory?.stats ?? {}
  const memoryCount =
    asNumber(stats.working?.count)
    + asNumber(stats.episodic?.count)
    + semanticCount(stats.semantic)

  const addedToday =
    asNumber(memory?.added_today?.working)
    + asNumber(memory?.added_today?.episodic)

  const automCount = selectAutomationProjection(automation).items.length

  // installed_skills 为 0 也是有效读数（显式 0 不回退）；仅在字段缺失/非数时降级。
  const skillCount =
    (typeof summary?.installed_skills === 'number' ? summary.installed_skills : undefined)
    ?? (typeof summary?.active_skills === 'number' ? summary.active_skills : undefined)
    ?? (typeof input.growth?.count === 'number' ? input.growth.count : undefined)
    ?? 0

  return {
    skillCount,
    memoryCount,
    addedToday,
    automCount,
    sessionsTotal: asNumber(summary?.sessions_total),
    companionDays: asNumber(summary?.companion_days),
    companionSince: summary?.companion_since ?? null,
  }
}
