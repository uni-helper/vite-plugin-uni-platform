import { existsSync } from 'node:fs'
import { createRequire } from 'node:module'
// overwrite uni-cli-shared utils normalizePagePath
import { isAbsolute, resolve } from 'node:path'
import { isApp, isAppX, inputDir as uniInputDir } from '@uni-helper/uni-env'
import { missingBaseMessage } from './message'
import { joinPlatformSuffixes, platforms } from './platform'

// 包只发 ESM。用 import.meta.url 创建 require，以便加载要打补丁的 CJS 内部模块。
const _require = createRequire(import.meta.url)

// 获取原始模块对象
const uniUtils = _require('@dcloudio/uni-cli-shared/dist/utils.js')
const uniResolve = _require('@dcloudio/uni-cli-shared/dist/resolve.js')
const constants = _require('@dcloudio/uni-cli-shared/dist/constants.js')

// 解决 MP 和 APP 平台页面文件不存在时不继续执行的问题
// @ts-expect-error ignore
uniUtils.normalizePagePath = function (pagePath, pagePlatform) {
  const absolutePagePath = resolve(uniInputDir ?? '.', pagePath)
  const isAppPage = pagePlatform === 'app' || Boolean(pagePlatform?.startsWith('app-')) || isApp
  const extensions = isAppX
    ? (isAppPage ? constants.X_PAGE_EXTNAME_APP : constants.X_PAGE_EXTNAME)
    : (isAppPage ? constants.PAGE_EXTNAME_APP : constants.PAGE_EXTNAME)
  const candidatePlatforms = [...platforms]
  if (pagePlatform && !candidatePlatforms.includes(pagePlatform))
    candidatePlatforms.push(pagePlatform)

  for (const extname of extensions) {
    // 平台文件优先。这样基础文件和平台文件不会同时注册同一个页面。
    for (const platformName of candidatePlatforms) {
      // 页面路由不带扩展名。目录名和文件名里的点都属于路由本身。
      const withPlatform = `${absolutePagePath}.${platformName}${extname}`
      if (existsSync(withPlatform))
        return `${pagePath}.${platformName}${extname}`
    }

    if (existsSync(absolutePagePath + extname))
      return pagePath + extname
  }
  console.error(`${pagePath} not found`)
}

// 解决非页面文件不存在时无法 resolve 的问题
const requireResolve = uniResolve.requireResolve
// @ts-expect-error ignore
uniResolve.requireResolve = function (filename, basedir) {
  try {
    return requireResolve(filename, basedir)
  }
  catch (error) {
    const platformFiles = joinPlatformSuffixes(filename)
    let platformError: unknown = error
    for (const platformFile of platformFiles) {
      try {
        return requireResolve(platformFile, basedir)
      }
      catch (nextError) {
        platformError = nextError
      }
    }
    // 基础文件和平台文件都不存在时，平台文件的错误无法说明缺的是基础实现。
    // 只对绝对路径（项目内文件）换文案。包名保留原错误。
    if (isAbsolute(filename)) {
      throw new Error(missingBaseMessage(filename, platformFiles), { cause: error })
    }
    throw platformError
  }
}
