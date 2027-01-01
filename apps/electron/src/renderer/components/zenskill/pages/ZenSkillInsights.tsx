/**
 * ZenSkillInsights — 洞察页（D4.2 骨架对齐）
 *
 * 结构：42px 页头 + 4 个 KPI 卡 + 优先级/类型筛选 + 两列洞察卡 + 底部类型分布/已读记录。
 * 数据：仍只读 proactive_insight（type/title/content/level），不伪造来源、采纳、置信度。
 */
import React, { useCallback, useState, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { Lightbulb, Filter } from 'lucide-react'
import { PageHeader } from '../ui/PageHeader'
import { EmptyState } from '../ui/EmptyState'
import { useMcpTool } from '@/hooks/zenskill/useMcpTool'
import { PageToChatBridge } from '../PageToChatBridge'
import { ZENSKILL_SOURCE_SLUG } from '../zenskill-registry'

interface InsightItem {
  insight_id?: string
  type?: string
  title?: string
  content?: string
  level?: string
  is_read?: boolean
}

interface InsightsData {
  items?: InsightItem[]
}

interface ZenSkillInsightsProps {
  workspaceId?: string
}

type LevelFilter = 'all' | 'critical' | 'high' | 'medium' | 'low' | 'read'

const TYPE_LABELS: Record<string, string> = {
  warning: '提醒',
  info: '提示',
  success: '成功',
  bottleneck: '瓶颈',
  celebration: '庆祝',
  anomaly: '异常',
}

const LEVEL_LABELS: Record<string, string> = {
  critical: '紧急',
  high: '高',
  medium: '中',
  low: '低',
}

const LEVEL_TAG: Record<string, string> = {
  critical: 'o',
  high: 'o',
  medium: 'y',
  low: 'n',
}

function itemId(item: InsightItem): string {
  return item.insight_id || item.title || item.content || ''
}

export function ZenSkillInsights({ workspaceId }: ZenSkillInsightsProps) {
  const { t } = useTranslation()
  const typeLabel = (type: string) =>
    type === 'milestone' ? t('zenskill.readout.skillMilestones') : (TYPE_LABELS[type] ?? type)
  const insights = useMcpTool<InsightsData>(workspaceId, ZENSKILL_SOURCE_SLUG, 'proactive_insight', {})

  const [levelFilter, setLevelFilter] = useState<LevelFilter>('all')
  const [typeFilter, setTypeFilter] = useState<string>('all')
  const [readIds, setReadIds] = useState<Set<string>>(new Set())

  const allItems = useMemo(() => insights.data?.items ?? [], [insights.data])
  const isItemRead = useCallback((item: InsightItem) => !!item.is_read || readIds.has(itemId(item)), [readIds])
  const counts = useMemo(() => {
    const byLevel = { critical: 0, high: 0, medium: 0, low: 0 }
    let read = 0
    for (const it of allItems) {
      if (it.level === 'critical') byLevel.critical += 1
      else if (it.level === 'high') byLevel.high += 1
      else if (it.level === 'medium') byLevel.medium += 1
      else byLevel.low += 1
      if (it.is_read || readIds.has(itemId(it))) read += 1
    }
    return { total: allItems.length, ...byLevel, read }
  }, [allItems, readIds])

  const filtered = useMemo(() => {
    return allItems.filter((item) => {
      const id = itemId(item)
      if (typeFilter !== 'all' && item.type !== typeFilter) return false
      if (levelFilter === 'read') return !!item.is_read || readIds.has(id)
      if (levelFilter !== 'all' && item.level !== levelFilter) return false
      return true
    })
  }, [allItems, typeFilter, levelFilter, readIds])

  const typeCounts = useMemo(() => {
    const map = new Map<string, number>()
    for (const it of allItems) {
      const key = it.type || 'info'
      map.set(key, (map.get(key) ?? 0) + 1)
    }
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1])
  }, [allItems])

  const markRead = useCallback((item: InsightItem) => {
    const id = item.insight_id || itemId(item)
    setReadIds((prev) => new Set(prev).add(id))
    if (workspaceId) {
      void window.electronAPI.callMcpTool(workspaceId, ZENSKILL_SOURCE_SLUG, 'insight_mark_read', { id })
    }
  }, [workspaceId])

  const isLoading = insights.loading && !insights.data
  const hasError = insights.error && !insights.data

  const buildBridgePrompt = useCallback((data: InsightsData) => {
    const items = data.items ?? []
    if (items.length === 0) return ''
    const topTitle = typeof items[0]?.title === 'string' ? items[0].title : ''
    return `我有 ${items.length} 条洞察。` +
      (topTitle ? `最新：${topTitle}。` : '') +
      `帮我处理第一条。`
  }, [])

  const chip = (key: LevelFilter, label: string, n: number) => (
    <button
      key={key}
      type="button"
      className={`zsp-chip${levelFilter === key ? ' on' : ''}`}
      onClick={() => setLevelFilter(key)}
    >
      {label} <span style={{ opacity: 0.6, marginLeft: 3 }}>{n}</span>
    </button>
  )

  return (
    <div data-zs-page="insights" className="flex flex-col h-full">
      <PageHeader
        icon={Lightbulb}
        title={t('zenskill.insights.pageTitle', '洞察')}
        subtitle={t('zenskill.insights.pageSubtitle', '从会话与行动里提取的判断；采纳后产生下一步动作。')}
        actions={
          <>
            {isLoading && (
              <div className="h-1.5 w-16 rounded bg-muted/60 overflow-hidden">
                <div className="h-full w-1/2 bg-accent/50 animate-pulse" />
              </div>
            )}
            <PageToChatBridge
              pageName="Insights"
              workspaceId={workspaceId}
              contextData={{ items: insights.data?.items }}
              buildPrompt={buildBridgePrompt}
            />
          </>
        }
      />

      {hasError && (
        <div className="mx-4 mt-3 rounded border border-destructive/20 bg-destructive/5 px-3 py-2 text-xs text-destructive">
          {insights.error}
        </div>
      )}

      <div className="zsp-b">
        {/* KPI：与原型 4 卡同骨架，读真实数据 */}
        <div className="zsp-grid" style={{ gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', marginBottom: 12 }}>
          <div className="zsp-card">
            <div className="zsp-kpi">
              <span className="l">待处理</span>
              <span className="v">{counts.total}<small>条</small></span>
              <span className="s">来自 proactive_insight</span>
            </div>
          </div>
          <div className="zsp-card">
            <div className="zsp-kpi">
              <span className="l">高优先</span>
              <span className="v" style={{ color: 'var(--zsp-o)' }}>{counts.high}<small>条</small></span>
              <span className="s">level = high</span>
            </div>
          </div>
          <div className="zsp-card">
            <div className="zsp-kpi">
              <span className="l">中优先</span>
              <span className="v" style={{ color: 'var(--zsp-y)' }}>{counts.medium}<small>条</small></span>
              <span className="s">level = medium</span>
            </div>
          </div>
          <div className="zsp-card">
            <div className="zsp-kpi">
              <span className="l">本次已读</span>
              <span className="v">{counts.read}<small>条</small></span>
              <span className="s">仅本地会话内标记</span>
            </div>
          </div>
        </div>

        {/* 筛选：优先级 chip + 类型下拉（保留原类型筛选功能） */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
          {chip('all', '全部', counts.total)}
          {chip('critical', '紧急', counts.critical)}
          {chip('high', '高', counts.high)}
          {chip('medium', '中', counts.medium)}
          {chip('low', '低', counts.low)}
          {chip('read', '已读', counts.read)}
          <span style={{ flex: 1 }} />
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 11, color: 'var(--zsp-faint)' }}>
            <Filter size={12} />
            <select
              className="zsp-input"
              style={{ height: 24, fontSize: 11, padding: '0 6px' }}
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
            >
              <option value="all">全部类型</option>
              {Array.from(new Set([...typeCounts.map(([t]) => t), 'warning', 'info', 'success'])).map((type) => (
                <option key={type} value={type}>{typeLabel(type)}</option>
              ))}
            </select>
          </label>
        </div>

        {isLoading && (
          <div className="zsp-empty">正在读取洞察…</div>
        )}

        {!isLoading && filtered.length === 0 && (
          <EmptyState
            title="当前筛选下没有洞察"
            hint="换一个优先级或类型，或去对话里生成新的洞察"
          />
        )}

        {!isLoading && filtered.length > 0 && (
          <div className="zsp-grid" style={{ gridTemplateColumns: '1fr 1fr', marginBottom: 14 }}>
            {filtered.map((item, idx) => {
              const id = itemId(item) || String(idx)
              const level = item.level || 'low'
              const isRead = isItemRead(item)
              return (
                <article key={`${id}-${idx}`} className="zsp-card" style={isRead ? { opacity: 0.68 } : undefined}>
                  <div className="zsp-ch">
                    <h3>{item.title || '未命名洞察'}</h3>
                    <span className={`zsp-tag ${LEVEL_TAG[level] ?? 'n'}`}>{LEVEL_LABELS[level] ?? level}</span>
                  </div>
                  <div className="zsp-note" style={{ margin: '-2px 0 8px' }}>
                    类型：{typeLabel(item.type || 'info')} · 来源：proactive_insight · {isRead ? '已读' : '待处理'}
                  </div>
                  <p style={{ margin: 0, fontSize: 12, lineHeight: 1.75, color: 'var(--zsp-sub)' }}>
                    {item.content || '（该条洞察没有正文）'}
                  </p>
                  <div style={{ display: 'flex', gap: 8, marginTop: 11, alignItems: 'center' }}>
                    {isRead ? (
                      <span className="zsp-note">已读 ✓</span>
                    ) : (
                      <button type="button" className="zsp-btn pri sm" onClick={() => markRead(item)}>
                        标记已读
                      </button>
                    )}
                  </div>
                </article>
              )
            })}
          </div>
        )}

        {/* 底部：类型分布 + 已读记录（原型「洞察来源 / 处理记录」对应位） */}
        <div className="zsp-grid" style={{ gridTemplateColumns: '1.35fr 1fr' }}>
          <div className="zsp-card">
            <div className="zsp-ch"><h3>类型分布</h3><span>共 {counts.total} 条</span></div>
            {typeCounts.length === 0 ? (
              <div className="zsp-empty">暂无数据</div>
            ) : typeCounts.map(([type, n]) => {
              const pct = counts.total ? Math.round((n / counts.total) * 100) : 0
              return (
                <div key={type} className="zsp-row" style={{ padding: '5px 0', borderBottom: 'none' }}>
                  <span className="tx" style={{ width: 60, flex: '0 0 60px' }}>{typeLabel(type)}</span>
                  <div className="zsp-pb" style={{ flex: 1 }}><i style={{ width: `${pct}%` }} /></div>
                  <span className="mi">{pct}%</span>
                </div>
              )
            })}
          </div>
          <div className="zsp-card">
            <div className="zsp-ch"><h3>已读记录</h3><span>{counts.read} 条</span></div>
            {counts.read === 0 ? (
              <div className="zsp-empty">还没有标记已读的洞察</div>
            ) : allItems.filter((it) => isItemRead(it)).map((it, i) => (
              <div key={`${itemId(it)}-${i}`} className="zsp-row" style={{ padding: '6px 0' }}>
                <span className="zsp-tag g">已读</span>
                <span className="tx" style={{ fontSize: 11.5 }}>{it.title || '未命名洞察'}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
