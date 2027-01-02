/**
 * version-display.ts — 应用版本 / 界面设计基准的展示口径（单一出处）
 *
 * ★ 两个概念、两个字段，不能拼成一条：
 *   - 应用版本（app version）：桌面应用包版本，唯一来源 `apps/electron/package.json`
 *     （主仓 `scripts/sync_version.py` 门禁保证其与 pyproject 等四处一致）。
 *   - 界面设计基准（design baseline，如 D4.2）：界面与页面件对齐的设计稿版本，
 *     来自生成常量 `designVersionStamp.ts`（真相源 `docs/design/current/zenskill-pages-v4_2.json`）。
 *
 * 口径（2027-01-02 拍板）：
 *   - 侧栏品牌副标题只显示应用版本（`vX.Y.Z`）；不拼接设计稿版本。
 *   - 开发构建如需标识，只在应用版本后加 `-dev` 后缀。
 *   - 设计基准只在设置页单独成段展示，并注明「不是应用版本」。
 */
import { version as appVersion } from '../../../../package.json'
import { ZS_DESIGN } from './designVersionStamp'

/** 应用版本号（不含 `v` 前缀）；构建期随 `apps/electron/package.json` 打进渲染层。 */
export const APP_VERSION: string = appVersion

/** 界面设计基准版本（如 `D4.2`）—— 与 APP_VERSION 是两个不同字段。 */
export const DESIGN_BASELINE: string = ZS_DESIGN.version

export interface AppVersionOptions {
  /** 开发构建标识：只加 `-dev` 后缀，绝不拼接设计基准。 */
  dev?: boolean
}

/** 应用版本读数：`v0.9.26`（dev 构建：`v0.9.26-dev`）。 */
export function formatAppVersion(version: string = APP_VERSION, opts: AppVersionOptions = {}): string {
  const raw = String(version).trim()
  const base = raw.startsWith('v') ? raw : `v${raw}`
  return opts.dev ? `${base}-dev` : base
}

/** 侧栏品牌副标题：只有应用版本，不含设计基准字样。 */
export function formatBrandSubtitle(version: string = APP_VERSION, opts: AppVersionOptions = {}): string {
  return formatAppVersion(version, opts)
}

/** 设置页「界面设计基准」的明细读数：`22 页 113 件`；冻结日为空串时不显示日期。 */
export function formatDesignBaselineDetail(
  stamp: { frozenOn?: string; pages: number; components: number } = ZS_DESIGN,
): string {
  const frozen = stamp.frozenOn ? `冻结于 ${stamp.frozenOn} · ` : ''
  return `${frozen}${stamp.pages} 页 ${stamp.components} 件`
}

export { ZS_DESIGN }
