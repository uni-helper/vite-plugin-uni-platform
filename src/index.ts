import type { Plugin } from 'vite'
import type { ResolvedOptions, UserOptions } from './types'
import { existsSync, readFileSync } from 'node:fs'
import { isAbsolute } from 'node:path'
import { isMp } from '@uni-helper/uni-env'
import { createFilter } from 'vite'
import { missingBaseMessage } from './message'
import { hasPlatformSuffix, joinPlatformSuffixes, stripPlatformSuffix } from './platform'
// 导入即给 @dcloudio/uni-cli-shared 打补丁
import './hacker'

function resolveOptions(userOptions: UserOptions): ResolvedOptions {
  return {
    include: '**/*',
    exclude: [/[\\/]node_modules[\\/]/, /[\\/]\.git[\\/]/],
    ...userOptions,
  }
}

/**
 * 只处理本地文件导入。包名和虚拟模块的解析失败由其他插件负责。
 * 这里不改写其他插件的错误。配了 resolve.alias 的导入在这一步已经是绝对路径。
 * 相对导入仍是相对路径。
 */
function isLocalFileImport(source: string, importer: string | undefined): boolean {
  if (!importer || importer.startsWith('\0') || importer.startsWith('virtual:'))
    return false
  return source.startsWith('./') || source.startsWith('../') || isAbsolute(source)
}

export function VitePluginUniPlatform(userOptions: UserOptions = {}): Plugin {
  const options = resolveOptions(userOptions)
  const filter = createFilter(options.include, options.exclude)
  return {
    name: 'vite-plugin-uni-platform',
    enforce: 'pre',
    async resolveId(source, importer, options) {
      // 导入本身已带当前平台后缀时，直接交给后面的插件。
      if (hasPlatformSuffix(source))
        return null
      const sourceResolution = await this.resolve(source, importer, {
        ...options,
        skipSelf: true, // 避免无限循环
      })
      if (sourceResolution)
        return null
      // 默认解析失败。按平台优先级依次拼接后缀，再解析一次。
      const platformSources = joinPlatformSuffixes(source)
      let resolution: { id: string, external?: boolean | 'absolute' } | null = null
      let platformError: unknown
      for (const platformSource of platformSources) {
        try {
          resolution = await this.resolve(platformSource, importer, { ...options, skipSelf: true })
        }
        catch (error) {
          platformError = error
          resolution = null
          continue
        }
        if (resolution)
          break
      }
      if (!resolution) {
        if (!importer || !isLocalFileImport(source, importer)) {
          if (platformError)
            throw platformError
          return null
        }
        // commonjs--resolver 等解析器遇到未知后缀时会直接抛错。
        // 这里改成带「缺少基础实现」说明的错误。
        this.error({
          message: missingBaseMessage(source, platformSources, importer),
          id: importer,
        })
      }
      // 外部引用交给别的插件
      if (resolution.external)
        return resolution
      if (!filter(resolution.id))
        return null
      const isVue = /\.(?:vue|nvue|uvue)$/.test(resolution.id)
      // 小程序的 vue 文件去掉平台后缀，避免生成 test.mp-weixin.wxml。
      // 其他平台的文件直接使用 resolution。
      return (isMp && isVue)
        ? stripPlatformSuffix(resolution.id)
        : resolution
    },
    // 对不带平台后缀的 id，按平台优先级依次加载平台文件。
    async load(id) {
      if (hasPlatformSuffix(id))
        return
      for (const platformId of joinPlatformSuffixes(id)) {
        if (platformId === id || !filter(platformId))
          continue
        if (existsSync(platformId)) {
          return readFileSync(platformId, {
            encoding: 'utf-8',
          })
        }
      }
    },
  }
}

export default VitePluginUniPlatform
