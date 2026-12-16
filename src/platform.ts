import { basename, extname, join, parse } from 'node:path'
import { appPlatform, customScript, isAppXDom2, isAppXVapor, platform as uniPlatform, utsPlatform } from '@uni-helper/uni-env'
import { normalizePath } from 'vite'

function createPlatforms(): string[] {
  if (customScript)
    return [customScript]

  // uni-app x 蒸汽模式启用子平台和浏览器别名。
  // 当前 uni-app x 使用 UNI_APP_X_DOM2；uni-env 还提供 UNI_APP_X_VAPOR。
  // 普通 uni-app 只匹配 UNI_PLATFORM。
  if (!isAppXVapor && !isAppXDom2) {
    return uniPlatform
      ? [uniPlatform]
      : []
  }

  const active: string[] = []
  const add = (name: string | undefined): void => {
    if (name && !active.includes(name))
      active.push(name)
  }

  // 子平台放在前面。子平台文件和通用平台文件同时存在时，使用子平台文件。
  if (appPlatform)
    add(`app-${appPlatform}`)
  if (utsPlatform?.startsWith('app-'))
    add(utsPlatform)
  if (uniPlatform?.startsWith('app-'))
    add(uniPlatform)
  add(uniPlatform)
  if (active.some(name => name.startsWith('app-')) && !active.includes('app'))
    add('app')
  if (utsPlatform && !utsPlatform.startsWith('app-'))
    add(utsPlatform)
  if (active.includes('h5') || active.includes('web')) {
    add('h5')
    add('web')
  }
  return active
}

/**
 * 当前构建的有效平台名，按匹配优先级排序。
 *
 * uni-app x 的 App 构建使用 `UNI_PLATFORM=app`。Android、iOS 和
 * HarmonyOS 的子平台写在 `UNI_APP_PLATFORM` 或 `UNI_UTS_PLATFORM` 中。
 * `h5` 和 `web` 是同一类浏览器目标，两个名字都匹配。
 */
export const platforms = createPlatforms()

/** 去掉 Vite 模块 id 的查询参数和哈希，只保留文件路径。 */
export function cleanUrl(id: string): string {
  return id.replace(/[?#].*$/, '')
}

export function hasPlatformSuffix(id: string): boolean {
  const cleanId = cleanUrl(id)
  const fileName = basename(cleanId, extname(cleanId))
  return platforms.some(platformName => fileName.endsWith(`.${platformName}`))
}

export function joinPlatformSuffix(id: string, platformName: string): string {
  const cleanId = cleanUrl(id)
  const suffix = id.slice(cleanId.length)
  const { base, ext } = parse(cleanId)
  if (!base)
    return id
  // 后缀只加在文件名上。目录名里的点（如 pages/v1.2/detail）不是扩展名。
  // 没有扩展名时接在文件名末尾。这样 `@/utils/test` 也能拼出 test.{platform}。
  const name = ext
    ? base.slice(0, -ext.length)
    : base
  // 文件名之前的部分原样保留。不要重新拼路径，否则会丢掉 ./ 前缀或分隔符。
  return `${cleanId.slice(0, cleanId.length - base.length)}${name}.${platformName}${ext}${suffix}`
}

export function joinPlatformSuffixes(id: string): string[] {
  return platforms.map(platformName => joinPlatformSuffix(id, platformName))
}

export function stripPlatformSuffix(id: string): string {
  const cleanId = cleanUrl(id)
  const suffix = id.slice(cleanId.length)
  const { dir, name, ext } = parse(cleanId)
  for (const platformName of platforms) {
    const platformSuffix = `.${platformName}`
    if (name.endsWith(platformSuffix))
      return `${normalizePath(join(dir, `${name.slice(0, -platformSuffix.length)}${ext}`))}${suffix}`
  }
  return `${normalizePath(cleanId)}${suffix}`
}
