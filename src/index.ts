import type { Plugin } from 'vite'
import type { ResolvedOptions, UserOptions } from './types'
import { existsSync, readFileSync } from 'node:fs'
import { isAbsolute } from 'node:path'
import { isMp } from '@uni-helper/uni-env'
import { createFilter } from 'vite'
import { missingBaseMessage } from './message'
import { cleanUrl, hasPlatformSuffix, joinPlatformSuffixes, stripPlatformSuffix } from './platform'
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
  let assetsInclude: (file: string) => boolean = () => false
  return {
    name: 'vite-plugin-uni-platform',
    enforce: 'pre',
    configResolved(config) {
      assetsInclude = config.assetsInclude
    },
    async resolveId(source, importer, options) {
      // 导入本身已带当前平台后缀时，直接交给后面的插件。
      if (hasPlatformSuffix(source))
        return null

      const sourceResolution = await this.resolve(source, importer, {
        ...options,
        skipSelf: true, // 避免无限循环
      })
      const sourceClean = cleanUrl(source)
      const sourceHasQuery = sourceClean !== source
      const assetPath = sourceResolution
        ? cleanUrl(sourceResolution.id)
        : sourceClean
      const sourceIsAsset = assetsInclude(assetPath)
      const sourceNeedsFile = sourceHasQuery
        && /[?&](?:raw|url|inline|worker|sharedworker|init|import)(?:&|$)/.test(source)
      // 需要读取原文件的查询参数和资产由后续插件处理，优先解析平台文件。
      // Vue 等插件的内部查询（如 ?vue&type=script）继续使用基础路径。
      if (sourceResolution && !sourceNeedsFile && !sourceIsAsset)
        return null

      // 默认解析失败，或文件查询/资产需要选择平台文件。
      // 按平台优先级依次拼接后缀，再解析一次。
      const platformSources = joinPlatformSuffixes(source)
      let resolution: { id: string, external?: boolean | 'absolute' } | null = null
      let platformError: unknown
      for (const platformSource of platformSources) {
        try {
          const candidate = await this.resolve(platformSource, importer, { ...options, skipSelf: true })
          if (!candidate) {
            resolution = null
            continue
          }
          // 插件可能返回带查询参数的不存在路径。基础文件存在时，必须确认平台文件存在。
          if (sourceResolution && !candidate.external && !existsSync(cleanUrl(candidate.id))) {
            resolution = null
            continue
          }
          resolution = candidate
          break
        }
        catch (error) {
          platformError = error
          resolution = null
        }
      }
      if (!resolution) {
        // 基础文件已能解析，且查询参数或资产没有匹配到平台文件。
        if (sourceResolution)
          return null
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
      const resolutionClean = cleanUrl(resolution.id)
      if (!filter(resolutionClean))
        return null
      const isVue = /\.(?:vue|nvue|uvue)$/.test(resolutionClean)
      // 文件查询导入交给后续插件读取平台文件，不能改成基础路径。
      if (sourceNeedsFile || resolutionClean !== resolution.id)
        return resolution
      // 小程序的 vue 文件去掉平台后缀，避免用户导入的模块按平台文件名命名。
      // 页面入口的路径由 normalizePagePath 返回，不走这个分支。
      return (isMp && isVue)
        ? stripPlatformSuffix(resolution.id)
        : resolution
    },
    // 对不带平台后缀的 id，按平台优先级依次加载平台文件。
    async load(id) {
      const cleanId = cleanUrl(id)
      if (hasPlatformSuffix(id) || cleanId !== id || assetsInclude(cleanId))
        return
      for (const platformId of joinPlatformSuffixes(id)) {
        if (platformId === id)
          continue
        const cleanPlatformId = cleanUrl(platformId)
        if (!filter(cleanPlatformId))
          continue
        if (existsSync(cleanPlatformId)) {
          this.addWatchFile(cleanPlatformId)
          return readFileSync(cleanPlatformId, {
            encoding: 'utf-8',
          })
        }
      }
    },
  }
}

export default VitePluginUniPlatform
