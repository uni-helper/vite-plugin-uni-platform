import { normalizePath } from 'vite'
import { platforms } from './platform'

/**
 * 「基础文件和平台文件都不存在」的报错文案。
 *
 * Vite 的 `resolveId` 和 `uni-cli-shared` 的 `requireResolve` 补丁共用这段文案。
 * 分开写会产生两种说法，排查时对不上。
 */
export function missingBaseMessage(source: string, platformSources: string[], importer?: string): string {
  const platformNames = platforms.join('、')
  const platformFiles = platformSources.map(file => `"${file}"`).join('、')
  let message = `缺少基础实现：无法解析 "${source}"。基础文件不存在，当前平台 ${platformNames} 的文件 ${platformFiles} 也不存在。`
  if (importer) {
    message += `导入方：${normalizePath(importer)}`
  }
  return message
}
