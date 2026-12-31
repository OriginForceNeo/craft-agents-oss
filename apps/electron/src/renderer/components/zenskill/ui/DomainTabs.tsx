/**
 * DomainTabs — D4.2 页内页签条（原型 `.tabs`）
 *
 * 侧栏只保留「工作 / 成长」一级域入口；域内子页（画像·状态/目标/计划/习惯、
 * 助手·设定/记忆、协同·总览/回路/集群、技能·图谱/市场）由本组件在页头下方承载。
 * 取值：高 30px、12px 字、底部 2px 主色指示条、未选为次级文字色。
 */
import React from 'react'
import { navigate, type Route } from '@/lib/navigate'

export interface DomainTabItem {
  key: string
  label: string
  active?: boolean
  route?: Route | string
  onClick?: () => void
}

export function DomainTabs({ tabs, inline }: { tabs: DomainTabItem[]; inline?: boolean }) {
  return (
    <nav className={inline ? 'zsp-tabs zsp-tabs--inline' : 'zsp-tabs'} role="tablist" aria-label="子页面切换">
      {tabs.map((tab) => (
        <button
          key={tab.key}
          type="button"
          role="tab"
          aria-selected={!!tab.active}
          className={tab.active ? 'on' : undefined}
          onClick={() => {
            if (tab.onClick) tab.onClick()
            else if (tab.route) navigate(tab.route as Route)
          }}
        >
          {tab.label}
        </button>
      ))}
    </nav>
  )
}

export default DomainTabs
