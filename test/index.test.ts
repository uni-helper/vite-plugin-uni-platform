import type { Plugin } from 'vite'
import { Buffer } from 'node:buffer'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { build } from 'vite'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

// 插件导入时会给 @dcloudio/uni-cli-shared 打补丁，那部分跟 resolveId / load 无关，
// 而测试环境里没有 uni-cli-shared，所以这里把它换掉
vi.mock('../src/hacker', () => ({}))

const ENV_KEYS = [
  'UNI_PLATFORM',
  'UNI_APP_X',
  'UNI_APP_X_DOM2',
  'UNI_APP_X_VAPOR',
  'UNI_APP_PLATFORM',
  'UNI_UTS_PLATFORM',
  'UNI_CUSTOM_SCRIPT',
  'UNI_INPUT_DIR',
] as const

/**
 * 临时项目里 `page` 只有带平台后缀的文件，`base` 和 `app.uvue` 则同时有基础文件和平台文件。
 */
const FIXTURE: Record<string, string> = {
  'src/main.ts': [
    'export { value as page } from \'./page.ts\'',
    'export { value as base } from \'./base.ts\'',
    'export { value as detail } from \'./pages/v1.2/detail\'',
    'export { value as uvue } from \'./app.uvue\'',
    '',
  ].join('\n'),
  'src/page.h5.ts': 'export const value = \'page-h5\'',
  'src/page.mp-weixin.ts': 'export const value = \'page-mp-weixin\'',
  'src/page.app.ts': 'export const value = \'page-app-general\'',
  'src/page.app-android.ts': 'export const value = \'page-app-android\'',
  'src/page.app-ios.ts': 'export const value = \'page-app-ios\'',
  'src/base.ts': 'export const value = \'base-file\'',
  'src/base.h5.ts': 'export const value = \'base-h5\'',
  'src/base.app.ts': 'export const value = \'base-app-general\'',
  'src/base.app-android.ts': 'export const value = \'base-app-android\'',
  'src/base.app-ios.ts': 'export const value = \'base-app-ios\'',
  // 目录名里带点，后缀只能加在文件名上（uni-pages 也按这个规则认平台页）
  'src/pages/v1.2/detail.h5.ts': 'export const value = \'detail-h5\'',
  'src/pages/v1.2/detail.mp-weixin.ts': 'export const value = \'detail-mp-weixin\'',
  'src/pages/v1.2/detail.app.ts': 'export const value = \'detail-app-general\'',
  'src/pages/v1.2/detail.app-android.ts': 'export const value = \'detail-app-android\'',
  'src/pages/v1.2/detail.app-ios.ts': 'export const value = \'detail-app-ios\'',
  // .uvue 文件只测试路径选择，不运行 uni-app x 编译器
  'src/app.uvue': 'export const value = \'uvue-base\'',
  'src/app.app.uvue': 'export const value = \'uvue-app-general\'',
  'src/app.app-android.uvue': 'export const value = \'uvue-app-android\'',
  'src/app.app-ios.uvue': 'export const value = \'uvue-app-ios\'',
  'src/only.h5.uvue': 'export const value = \'uvue-only-h5\'',
}

let root: string

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'uni-platform-'))
  await mkdir(join(root, 'src/pages/v1.2'), { recursive: true })
  for (const [name, content] of Object.entries(FIXTURE))
    await writeFile(join(root, name), content)
})

afterEach(async () => {
  for (const key of ENV_KEYS)
    delete process.env[key]
  await rm(root, { recursive: true, force: true })
})

const uvuePlugin: Plugin = {
  name: 'test-uvue',
  enforce: 'pre',
  async load(id) {
    if (id.endsWith('.uvue'))
      return readFile(id, 'utf8')
  },
  transform(code, id) {
    if (id.endsWith('.uvue'))
      return { code, map: null }
  },
}

/** 用指定平台真正跑一次 Vite 构建，返回产物内容 */
async function bundle(platform: string, env: Record<string, string> = {}): Promise<string> {
  for (const key of ENV_KEYS)
    delete process.env[key]
  process.env.UNI_PLATFORM = platform
  for (const [key, value] of Object.entries(env))
    process.env[key] = value
  // 平台名在模块加载时从环境变量读入，换平台要重新导入插件
  vi.resetModules()
  const { default: VitePluginUniPlatform } = await import('../src/index')
  await build({
    root,
    configFile: false,
    logLevel: 'silent',
    plugins: [
      VitePluginUniPlatform(),
      uvuePlugin,
    ],
    resolve: {
      extensions: ['.ts', '.uvue', '.js', '.json'],
    },
    build: {
      minify: false,
      outDir: 'dist',
      lib: {
        entry: join(root, 'src/main.ts'),
        formats: ['es'],
      },
      rollupOptions: {
        output: { entryFileNames: 'main.js' },
      },
    },
  })
  return readFile(join(root, 'dist/main.js'), 'utf8')
}

it('基础文件不存在时用当前平台的文件', async () => {
  const h5 = await bundle('h5')
  expect(h5).toContain('page-h5')
  expect(h5).not.toContain('page-mp-weixin')

  const mp = await bundle('mp-weixin')
  expect(mp).toContain('page-mp-weixin')
  expect(mp).not.toContain('page-h5')
})

it('平台文件存在时覆盖基础文件', async () => {
  const h5 = await bundle('h5')
  expect(h5).toContain('base-h5')
  expect(h5).not.toContain('base-file')
})

it('目录名带点时后缀只加在文件名上', async () => {
  const h5 = await bundle('h5')
  expect(h5).toContain('detail-h5')
  expect(h5).not.toContain('detail-mp-weixin')
})

it('基础文件和当前平台文件都不存在时报缺少基础实现', async () => {
  await writeFile(join(root, 'src/only-h5.h5.ts'), 'export const value = \'only-h5\'')
  await writeFile(join(root, 'src/main.ts'), 'export { value } from \'./only-h5.ts\'\n')

  // 换到没有对应平台文件的平台：基础文件没有，only-h5.mp-weixin.ts 也没有
  await expect(bundle('mp-weixin')).rejects.toThrow('缺少基础实现')
})

it('包名解析失败时不套用缺少基础实现的报错', async () => {
  await writeFile(join(root, 'src/main.ts'), 'export { value } from \'not-installed-pkg\'\n')

  let message = ''
  try {
    await bundle('h5')
  }
  catch (error) {
    message = (error as Error).message
  }

  expect(message).not.toContain('缺少基础实现')
})

it('uni-app-x App 子平台文件覆盖通用 App 文件', async () => {
  const android = await bundle('app', {
    UNI_APP_X: 'true',
    UNI_APP_X_DOM2: 'true',
    UNI_APP_PLATFORM: 'android',
    UNI_UTS_PLATFORM: 'app-android',
  })
  expect(android).toContain('base-app-android')
  expect(android).toContain('uvue-app-android')
  expect(android).toContain('detail-app-android')
  expect(android).toContain('page-app-android')
  expect(android).not.toContain('base-app-general')
  expect(android).not.toContain('uvue-app-general')
  expect(android).not.toContain('uvue-app-ios')

  const ios = await bundle('app', {
    UNI_APP_X: 'true',
    UNI_APP_X_DOM2: 'true',
    UNI_APP_PLATFORM: 'ios',
    UNI_UTS_PLATFORM: 'app-ios',
  })
  expect(ios).toContain('base-app-ios')
  expect(ios).toContain('uvue-app-ios')
  expect(ios).toContain('detail-app-ios')
  expect(ios).toContain('page-app-ios')
  expect(ios).not.toContain('base-app-android')
})

it('只有 uvue 平台文件时也能解析', async () => {
  await writeFile(join(root, 'src/main.ts'), 'export { value } from \'./only\'\n')

  const h5 = await bundle('h5', { UNI_APP_X: 'true', UNI_APP_X_DOM2: 'true' })
  expect(h5).toContain('uvue-only-h5')
})

it('uni-app-x 中 h5 和 web 视为同一个浏览器目标', async () => {
  const web = await bundle('web', { UNI_APP_X: 'true', UNI_APP_X_DOM2: 'true' })
  expect(web).toContain('page-h5')
  expect(web).toContain('base-h5')
})

it('查询参数导入使用平台文件', async () => {
  await writeFile(join(root, 'src/main.ts'), 'export { default as raw } from \'./base.ts?raw\'\n')

  const h5 = await bundle('h5')
  expect(h5).toContain('base-h5')
  expect(h5).not.toContain('base-file')

  await writeFile(join(root, 'src/plain.ts'), 'export const value = \'plain\'')
  await writeFile(join(root, 'src/main.ts'), 'export { default as raw } from \'./plain.ts?raw\'\n')
  const plain = await bundle('h5')
  expect(plain).toContain('plain')
})

it('平台资产文件覆盖基础资产', async () => {
  await writeFile(join(root, 'src/logo.png'), Buffer.from([1, 2, 3]))
  await writeFile(join(root, 'src/logo.h5.png'), Buffer.from([4, 5, 6]))
  await writeFile(join(root, 'src/main.ts'), 'import logo from \'./logo.png\'\nexport default logo\n')

  const h5 = await bundle('h5')
  expect(h5).toContain('BAUG')
  expect(h5).not.toContain('AQID')
})

it('小程序导入的 vue 文件去掉平台后缀', async () => {
  await writeFile(join(root, 'src/component.mp-weixin.uvue'), 'export const value = \'component-mp-weixin\'')
  await writeFile(join(root, 'src/main.ts'), 'export const load = () => import(\'./component.uvue\')\n')

  const mp = await bundle('mp-weixin')
  expect(mp).toContain('component-')
  expect(mp).not.toContain('component.mp-weixin')
})
