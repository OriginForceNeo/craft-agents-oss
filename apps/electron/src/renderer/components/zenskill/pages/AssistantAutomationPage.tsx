/**
 * AssistantAutomationPage — D4.2 助手域「自动化」页签。
 *
 * 数据来自 habit_automation(list) 的真实投影（习惯自动化配置）；原生自动化
 * 引擎的完整管理（新建/立即运行/暂停）仍在 automations 页，这里只读展示并给入口。
 */
import React, { useMemo } from 'react'
import { Repeat, Play } from 'lucide-react'
import { PageHeader } from '../ui/PageHeader'
import { DomainTabs } from '../ui/DomainTabs'
import { EmptyState } from '../ui/EmptyState'
import { useMcpTool, extractMcpJson } from '@/hooks/zenskill/useMcpTool'
import { ZENSKILL_SOURCE_SLUG } from '../zenskill-registry'
import { navigate, type Route } from '@/lib/navigate'

interface AutomItem {
  habit_id?: string
  title?: string
  automation?: Record<string, unknown>
  matcher_id?: string
}
interface AutomData { ok?: boolean; items?: AutomItem[]; message?: string }
interface Props { workspaceId?: string }

export function AssistantAutomationPage({ workspaceId }: Props) {
  const autom = useMcpTool<AutomData>(workspaceId, ZENSKILL_SOURCE_SLUG, 'habit_automation', { action: 'list' })
  const data = useMemo(() => extractMcpJson(autom.data) as AutomData | null, [autom.data])
  const items = useMemo(() => (data?.items ?? []).filter((i) => Object.keys(i.automation ?? {}).length > 0), [data])
  const enabledCount = items.filter((i) => i.automation?.enabled !== false).length
  const loading = autom.loading && !autom.data

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        icon={Repeat}
        title="自动化"
        subtitle={`${items.length} 项 · ${enabledCount} 项启用 · 习惯自动化的真实投影；运行与调度在自动化引擎。`}
        tabs={<DomainTabs inline tabs={[
          { key: 'settings', label: '设定', route: 'zenskill/assistant' },
          { key: 'memory', label: '记忆', route: 'zenskill/memory' },
          { key: 'automation', label: '自动化', active: true, route: 'zenskill/assistant-automation' },
          { key: 'growth', label: '成长', route: 'zenskill/assistant-growth' },
        ]} />}
      />
      <div className="flex-1 overflow-y-auto px-6 py-5">
        {autom.error && !data ? (
          <EmptyState title="读不到自动化配置" hint={autom.error} action={
            <button type="button" className="rounded-md border border-border px-2.5 py-1 text-xs text-foreground hover:bg-muted" onClick={() => autom.refresh()}>重试</button>
          } />
        ) : loading ? (
          <EmptyState title="正在读取自动化配置…" />
        ) : items.length === 0 ? (
          <EmptyState
            title="还没有配置自动化"
            hint="在习惯里开启自动记录/提醒后，会在这里投影出来。"
            action={<button type="button" className="rounded-md bg-accent px-2.5 py-1 text-xs text-white hover:opacity-90" onClick={() => navigate('automations' as Route)}>打开自动化管理</button>}
          />
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3.5">
              {items.map((item) => {
                const cfg = item.automation ?? {}
                const enabled = cfg.enabled !== false
                const cron = typeof cfg.cron === 'string' ? cfg.cron : typeof cfg.schedule === 'string' ? cfg.schedule : '随习惯节奏'
                return (
                  <section key={item.habit_id || item.title} className="rounded-[14px] border border-border bg-card p-4" style={enabled ? undefined : { opacity: 0.72 }}>
                    <div className="mb-2 flex items-center gap-2">
                      <h3 className="text-[13px] font-semibold text-foreground">{item.title || item.habit_id || '未命名习惯'}</h3>
                      <span className={`ml-auto rounded px-1.5 py-0.5 text-[10px] ${enabled ? 'bg-accent/10 text-accent' : 'bg-muted text-muted-foreground'}`}>
                        {enabled ? '启用' : '已暂停'}
                      </span>
                    </div>
                    <div className="text-[11px] leading-relaxed text-neutral">
                      调度：{cron} · 提醒：{cfg.remind === true ? '开' : cfg.remind === false ? '关' : '—'} · 自动记录：{cfg.autoRecord === true ? '开' : cfg.autoRecord === false ? '关' : '—'}
                    </div>
                    <div className="mt-2 rounded-[8px] bg-muted/50 px-2.5 py-2 text-[11px] text-neutral">
                      投影 ID：{item.matcher_id || '—'}
                    </div>
                  </section>
                )
              })}
            </div>
            <div className="mt-3.5 rounded-[14px] border border-border bg-card p-4">
              <div className="mb-1.5 flex items-center gap-2">
                <h3 className="text-[13px] font-semibold text-foreground">运行记录</h3>
                <span className="text-caption text-neutral">由原生自动化引擎维护</span>
              </div>
              <button type="button" className="rounded-md border border-border px-2.5 py-1 text-xs text-foreground hover:bg-muted" onClick={() => navigate('automations' as Route)}>
                <Play className="h-3 w-3" />打开自动化管理（新建 / 立即运行 / 暂停）
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
