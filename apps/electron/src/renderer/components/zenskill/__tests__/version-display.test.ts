/**
 * version-display.test.ts — 版本信息展示契约（应用版本 ≠ 界面设计基准）
 *
 * 事故背景（2027-01-02）：
 *   侧栏品牌副标题曾把应用版本与设计稿版本拼成同一条：`v${appVersion} · 设计稿 D4.2`，
 *   用户看到的是「v0.9.25 · 设计稿 D4.2」这类混合读数，无法判断哪个是真正的应用版本；
 *   设置页的读数组标题叫「设计版本」，也容易被当成应用版本。
 *
 * 本测试钉住的口径：
 *   ① 侧栏品牌副标题只显示应用版本（`vX.Y.Z`，开发构建只加 `-dev` 后缀），不含设计稿字样；
 *   ② 应用版本唯一来源 = `apps/electron/package.json`（渲染层只有 version-display.ts 读它）；
 *   ③ 设置页把「应用版本」与「界面设计基准」分成两个字段，并写明设计基准「不是应用版本」。
 */
import { describe, expect, test } from 'bun:test'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import {
  APP_VERSION,
  DESIGN_BASELINE,
  ZS_DESIGN,
  formatAppVersion,
  formatBrandSubtitle,
  formatDesignBaselineDetail,
} from '../version-display'

const RENDERER_DIR = join(import.meta.dir, '../../..') // apps/electron/src/renderer
const ELECTRON_PKG = join(import.meta.dir, '../../../../../package.json') // apps/electron/package.json
const APP_SHELL = join(RENDERER_DIR, 'components/app-shell/AppShell.tsx')
const SETTINGS_PAGE = join(RENDERER_DIR, 'pages/settings/AppSettingsPage.tsx')

/** 只取代码，去掉注释（注释里的说明文字不是展示内容）。 */
function stripComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')
}

const appShellCode = stripComments(readFileSync(APP_SHELL, 'utf8'))
const settingsCode = stripComments(readFileSync(SETTINGS_PAGE, 'utf8'))

function walkSources(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '__tests__') continue
    const p = join(dir, entry.name)
    if (entry.isDirectory()) walkSources(p, out)
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(p)
  }
  return out
}

describe('version-display —— 应用版本读数', () => {
  test('APP_VERSION 与 apps/electron/package.json 逐字一致（版本真源）', () => {
    const pkg = JSON.parse(readFileSync(ELECTRON_PKG, 'utf8')) as { version: string }
    expect(APP_VERSION).toBe(pkg.version)
  })

  test('应用版本读数为 vX.Y.Z', () => {
    expect(formatAppVersion('0.9.26')).toBe('v0.9.26')
    expect(formatBrandSubtitle('0.9.26')).toBe('v0.9.26')
    // 已带 v 前缀不重复加
    expect(formatAppVersion('v0.9.26')).toBe('v0.9.26')
    // 默认参数 = APP_VERSION
    expect(formatBrandSubtitle()).toBe(`v${APP_VERSION}`)
  })

  test('开发构建只加 -dev 后缀，不拼设计基准', () => {
    expect(formatBrandSubtitle('0.9.26', { dev: true })).toBe('v0.9.26-dev')
    const devLabel = formatBrandSubtitle(APP_VERSION, { dev: true })
    expect(devLabel).not.toContain('设计')
    expect(devLabel).not.toContain(DESIGN_BASELINE)
  })

  test('侧栏副标题不含设计稿 / 设计基准字样', () => {
    const subtitle = formatBrandSubtitle()
    expect(subtitle).not.toContain('设计稿')
    expect(subtitle).not.toContain('设计基准')
    expect(subtitle).not.toContain('D4')
    expect(subtitle).not.toContain('·')
  })
})

describe('version-display —— 界面设计基准（与 APP_VERSION 两个字段）', () => {
  test('DESIGN_BASELINE 来自生成常量 designVersionStamp.ts', () => {
    expect(DESIGN_BASELINE).toBe(ZS_DESIGN.version)
    expect(DESIGN_BASELINE).toMatch(/^D\d+(\.\d+)?$/)
    expect(DESIGN_BASELINE).not.toBe(formatAppVersion(APP_VERSION))
  })

  test('明细读数：冻结日为空串时不显示「冻结于」（不造空日期）', () => {
    expect(formatDesignBaselineDetail({ frozenOn: '', pages: 22, components: 113 })).toBe('22 页 113 件')
    expect(formatDesignBaselineDetail({ frozenOn: '2026-11-22', pages: 22, components: 113 })).toBe(
      '冻结于 2026-11-22 · 22 页 113 件',
    )
  })
})

describe('回归契约 —— 源码层不再回退', () => {
  test('AppShell 品牌副标题用 formatBrandSubtitle()，不再拼 `· 设计稿`', () => {
    expect(appShellCode).toContain('formatBrandSubtitle()')
    expect(appShellCode).not.toContain('设计稿')
    expect(appShellCode).not.toMatch(/v\$\{[^}]*\}\s*·\s*设计/)
  })

  test('渲染层只有 version-display.ts 从 package.json 读 version（唯一出处）', () => {
    const importers = walkSources(RENDERER_DIR)
      .filter((f) => /import\s*\{[^}]*version[^}]*\}\s*from\s*['"][^'"]*package\.json['"]/.test(readFileSync(f, 'utf8')))
      .map((f) => f.replace(RENDERER_DIR + '/', ''))
    expect(importers).toEqual(['components/zenskill/version-display.ts'])
  })

  test('渲染层不再出现「v${…} · 设计稿」拼接（任何文件）', () => {
    const offenders = walkSources(RENDERER_DIR).filter((f) =>
      /v\$\{[^}]+\}\s*·\s*设计稿/.test(readFileSync(f, 'utf8')),
    )
    expect(offenders).toEqual([])
  })

  test('设置页：应用版本与界面设计基准分属两个字段，并注明不是应用版本', () => {
    // 两个独立读数行
    expect(settingsCode).toContain('<SettingsRow label="应用版本">')
    expect(settingsCode).toContain('<SettingsRow label="界面设计基准">')
    // 应用版本用统一格式化，设计基准用生成常量
    expect(settingsCode).toContain('formatAppVersion(APP_VERSION)')
    expect(settingsCode).toContain('{DESIGN_BASELINE}')
    expect(settingsCode).toContain('formatDesignBaselineDetail()')
    // 明确「不是应用版本」
    expect(settingsCode).toContain('不是应用版本')
    // 旧读数组标题「设计版本（…）」不得回归（会被当成应用版本）
    expect(settingsCode).not.toContain('设计版本（ZenSkill）')
  })
})
