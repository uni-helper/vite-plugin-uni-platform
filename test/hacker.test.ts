import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { isAbsolute, join, resolve } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const fake = vi.hoisted(() => ({
  utils: {} as Record<string, any>,
  resolve: {} as Record<string, any>,
  constants: {
    X_PAGE_EXTNAME: ['.uvue', '.vue', '.tsx', '.jsx', '.js'],
    X_PAGE_EXTNAME_APP: ['.uvue', '.tsx', '.jsx', '.js'],
    PAGE_EXTNAME: ['.vue', '.nvue', '.tsx', '.jsx', '.js'],
    PAGE_EXTNAME_APP: ['.nvue', '.vue', '.tsx', '.jsx', '.js'],
  },
}))

function originalRequireResolve(filename: string, basedir?: string): string {
  const candidates = [
    filename,
    ...['.uvue', '.ts', '.js'].map(ext => filename + ext),
  ]
  for (const candidate of candidates) {
    const fullPath = isAbsolute(candidate)
      ? candidate
      : resolve(basedir ?? '', candidate)
    if (existsSync(fullPath))
      return fullPath
  }
  throw new Error(`Cannot find ${filename}`)
}

vi.mock('node:module', () => ({
  createRequire: () => (id: string) => {
    if (id.endsWith('/utils.js'))
      return fake.utils
    if (id.endsWith('/resolve.js'))
      return fake.resolve
    if (id.endsWith('/constants.js'))
      return fake.constants
    throw new Error(`Unexpected module: ${id}`)
  },
}))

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

let root: string

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'uni-platform-hacker-'))
  await mkdir(join(root, 'pages'), { recursive: true })
  fake.utils = {}
  fake.resolve = { requireResolve: originalRequireResolve }
})

afterEach(async () => {
  for (const key of ENV_KEYS)
    delete process.env[key]
  await rm(root, { recursive: true, force: true })
})

async function loadHacker(env: Record<string, string>): Promise<void> {
  for (const key of ENV_KEYS)
    delete process.env[key]
  process.env.UNI_INPUT_DIR = root
  for (const [key, value] of Object.entries(env))
    process.env[key] = value
  vi.resetModules()
  // 环境变量必须在模块加载前设置。模块在加载时读取环境变量，所以这里使用动态导入。
  await import('../src/hacker')
}

it('normalizePagePath 在 uni-app-x App 构建中优先选子平台的 uvue 文件', async () => {
  await writeFile(join(root, 'pages/home.app.uvue'), '')
  await writeFile(join(root, 'pages/home.app-android.uvue'), '')
  await writeFile(join(root, 'pages/base.uvue'), '')

  await loadHacker({
    UNI_APP_X: 'true',
    UNI_APP_X_DOM2: 'true',
    UNI_PLATFORM: 'app',
    UNI_APP_PLATFORM: 'android',
    UNI_UTS_PLATFORM: 'app-android',
  })

  expect(fake.utils.normalizePagePath('pages/home', 'app')).toBe('pages/home.app-android.uvue')
  expect(fake.utils.normalizePagePath('pages/base', 'app')).toBe('pages/base.uvue')
})

it('normalizePagePath 保留页面路径末段的点', async () => {
  await writeFile(join(root, 'pages/user.profile.app-android.uvue'), '')

  await loadHacker({
    UNI_APP_X: 'true',
    UNI_APP_X_DOM2: 'true',
    UNI_PLATFORM: 'app',
    UNI_APP_PLATFORM: 'android',
    UNI_UTS_PLATFORM: 'app-android',
  })

  expect(fake.utils.normalizePagePath('pages/user.profile', 'app')).toBe('pages/user.profile.app-android.uvue')
})

it('normalizePagePath 在 UNI_PLATFORM=app-harmony 时回退到 app 文件', async () => {
  await writeFile(join(root, 'pages/harmony.app.uvue'), '')
  await writeFile(join(root, 'pages/harmony.app-harmony.uvue'), '')

  await loadHacker({
    UNI_APP_X: 'true',
    UNI_APP_X_DOM2: 'true',
    UNI_PLATFORM: 'app-harmony',
    UNI_UTS_PLATFORM: 'app-harmony',
  })

  expect(fake.utils.normalizePagePath('pages/harmony', 'app-harmony')).toBe('pages/harmony.app-harmony.uvue')
  await rm(join(root, 'pages/harmony.app-harmony.uvue'))
  expect(fake.utils.normalizePagePath('pages/harmony', 'app-harmony')).toBe('pages/harmony.app.uvue')
})

it('requireResolve 解析 uvue 和 ts 平台文件，并保留扩展名', async () => {
  await mkdir(join(root, 'src'), { recursive: true })
  await writeFile(join(root, 'src/helper.h5.uvue'), '')
  await writeFile(join(root, 'src/data.web.ts'), '')

  await loadHacker({
    UNI_APP_X: 'true',
    UNI_APP_X_DOM2: 'true',
    UNI_PLATFORM: 'h5',
    UNI_UTS_PLATFORM: 'web',
  })

  const helper = fake.resolve.requireResolve(join(root, 'src/helper'), root)
  expect(helper).toBe(join(root, 'src/helper.h5.uvue'))

  const data = fake.resolve.requireResolve(join(root, 'src/data.ts'), root)
  expect(data).toBe(join(root, 'src/data.web.ts'))
})

it('requireResolve 在缺少基础实现时报错，并保留包名错误', async () => {
  await loadHacker({
    UNI_APP_X: 'true',
    UNI_APP_X_DOM2: 'true',
    UNI_PLATFORM: 'app',
    UNI_UTS_PLATFORM: 'app-android',
  })

  expect(() => fake.resolve.requireResolve(join(root, 'src/missing'), root))
    .toThrow('缺少基础实现')
  expect(() => fake.resolve.requireResolve(join(root, 'src/missing'), root))
    .toThrow('app-android、app')

  let packageError = ''
  try {
    fake.resolve.requireResolve('not-installed-pkg', root)
  }
  catch (error) {
    packageError = (error as Error).message
  }
  expect(packageError).toBe('Cannot find not-installed-pkg')
})

it('非 uni-app-x 蒸汽模式仍只按 UNI_PLATFORM 匹配页面后缀', async () => {
  await writeFile(join(root, 'pages/legacy.h5.vue'), '')
  await writeFile(join(root, 'pages/legacy.vue'), '')

  await loadHacker({ UNI_PLATFORM: 'h5' })

  expect(fake.utils.normalizePagePath('pages/legacy', 'h5')).toBe('pages/legacy.h5.vue')
})
