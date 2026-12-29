<a href="https://uni-helper.js.org/vite-plugin-uni-platform/"><img src="https://cdn.jsdelivr.net/gh/uni-helper/vite-plugin-uni-platform@main/banner.svg" alt="banner" width="100%"/></a>

# @uni-helper/vite-plugin-uni-platform

<p align="center">
  <img src="https://cdn.jsdelivr.net/gh/uni-helper/vite-plugin-uni-platform@main/logo.svg" alt="logo" width="256" height="256"/>
</p>

<p align="center">
  <a href="https://github.com/uni-helper/vite-plugin-uni-platform/blob/main/LICENSE"><img src="https://img.shields.io/github/license/uni-helper/vite-plugin-uni-platform?style=for-the-badge&labelColor=005947&color=eee" alt="License"></a>
  <a href="https://github.com/uni-helper/vite-plugin-uni-platform/stargazers"><img src="https://img.shields.io/github/stars/uni-helper/vite-plugin-uni-platform?style=for-the-badge&labelColor=005947&color=eee" alt="Stars"></a>
  <a href="https://npmx.dev/package/@uni-helper/vite-plugin-uni-platform"><img src="https://img.shields.io/npm/v/@uni-helper/vite-plugin-uni-platform?style=for-the-badge&labelColor=005947&color=eee" alt="NPM Version"></a>
  <a href="https://npmx.dev/package/@uni-helper/vite-plugin-uni-platform"><img src="https://img.shields.io/npm/dm/@uni-helper/vite-plugin-uni-platform?style=for-the-badge&labelColor=005947&color=eee" alt="NPM Downloads"></a>
</p>

<p align="center">
  <a href="https://github.com/kejunmao"><img src="https://img.shields.io/badge/Author-KeJun-blue?style=for-the-badge" alt="Author"></a>
  <a href="https://github.com/ModyQyW"><img src="https://img.shields.io/badge/Maintainer-ModyQyW-blue?style=for-the-badge" alt="Maintainer"></a>
</p>

按文件名分流的平台编译插件：`index.h5.vue` 只在 H5 生效，`index.mp-weixin.vue` 只在小程序生效。

不想看文档？直接问 AI 🤖 <a href="https://deepwiki.com/uni-helper/vite-plugin-uni-platform"><img src="https://deepwiki.com/badge.svg" alt="Ask DeepWiki"></a>

> **请考虑持续[赞助](https://github.com/ModyQyW/sponsors)以维持该项目的持续健康发展，非常感谢！🙏**

## 简介

uni-app 项目里想给某个平台单独写一份页面或工具函数，一般得在代码里堆 `#ifdef`。这个插件把分流搬到文件名上：带平台后缀的文件只在对应平台参与构建，其他平台看不到它，源码里也不用写条件判断。

插件只做文件替换，不改写文件内容，所以对 `.vue`、`.uvue`、`.ts`、`.scss` 都有效。普通 uni-app 用 `UNI_CUSTOM_SCRIPT` 或 `UNI_PLATFORM` 判断平台。配置了自定义编译脚本（比如 `uni -p h5-weixin`）时，插件用脚本名作为平台名。

插件支持 uni-app x 蒸汽模式的 TS 和 UVUE 文件。VDOM 模式和 UTS 不在支持范围内。

## 安装

```bash
pnpm i -D @uni-helper/vite-plugin-uni-platform
```

peer 依赖是 `vite ^5.0.0`。

> [!IMPORTANT]
> 本插件现在只构建 ESM 产物，`exports` 只有 `import` 字段，所以 Vite 配置文件需要按 ESM 加载：命名为 `vite.config.mts`，或者在 `package.json` 里设置 `"type": "module"`。已发布的 0.1.x 同时提供 CJS 和 ESM 入口。
>
> 配置按 ESM 加载后，`@dcloudio/vite-plugin-uni` 的 CJS 默认导出拿到的是模块对象而不是函数，需要换成 [@uni-helper/plugin-uni](https://github.com/uni-helper/plugin-uni) 的 ESM 导出。

## 快速开始

```ts
// vite.config.mts
import Uni from '@uni-helper/plugin-uni'
import UniPlatform from '@uni-helper/vite-plugin-uni-platform'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [
    UniPlatform(),
    Uni(),
  ],
})
```

目录里准备两份文件：

```text
src/pages/index.vue           # 所有平台的基础版本
src/pages/index.h5.vue        # 只在 H5 生效，覆盖上面的基础版本
src/pages/index.mp-weixin.vue # 只在微信小程序生效
```

构建 H5 时 `pages/index` 用的是 `index.h5.vue`，构建微信小程序时用的是 `index.mp-weixin.vue`。

## 使用

### 扫描规则

平台名来自 `@uni-helper/uni-env`：

- 普通 uni-app：有 `UNI_CUSTOM_SCRIPT` 时用脚本名，否则用 `UNI_PLATFORM`。只匹配这一个平台名。
- uni-app x 蒸汽模式：按优先级匹配多个平台名。App 先匹配子平台名（如 `app-android`），再匹配 `app`。浏览器目标同时匹配 `h5` 和 `web`。

判定平台文件只看文件名。去掉扩展名后，以 `.{platform}` 结尾就算平台文件。后缀加在文件名最后一个点之前。目录名里的点不算：

```text
pages/index.h5.vue          # 算，H5 的页面
pages/index.app-android.uvue # 算，Android 的页面
pages/v1.2/detail.h5.vue    # 算，H5 的页面；v1.2 是目录名
pages/v1.2/detail.vue       # 不算
```

插件不扫描目录，也不改写文件内容。插件只在解析时替换路径，所以 `.vue`、`.uvue`、`.ts`、`.scss` 和平台资产文件都有效。替换范围由 `include`（默认 `**/*`）和 `exclude`（默认 `node_modules`、`.git`）决定。

### uni-app x 蒸汽模式

插件用 `@uni-helper/uni-env` 的 `isAppXDom2` 和 `isAppXVapor` 识别 uni-app x 蒸汽模式。当前 uni-app x 用 `UNI_APP_X_DOM2` 标记蒸汽模式。uni-env 还提供 `UNI_APP_X_VAPOR`。

uni-app x App 构建先读 `UNI_APP_PLATFORM`、`UNI_UTS_PLATFORM` 和 `UNI_PLATFORM`，从中得到子平台名。例如 `UNI_APP_PLATFORM=android` 或 `UNI_UTS_PLATFORM=app-android` 都得到 `app-android`。匹配顺序如下：

1. 子平台文件，例如 `index.app-android.uvue`。
2. 通用 App 文件，例如 `index.app.uvue`。
3. 基础文件，例如 `index.uvue`。

浏览器目标同时匹配 `h5` 和 `web`。两个文件都存在时，插件按环境变量给出的平台顺序选择文件。

### 处理规则

`resolveId` 依次做三件事：

1. 导入本来就有当前平台后缀，直接交给后面的插件。
2. 原路径能解析，且导入不带需要读取原文件的查询参数、不是资产文件时，交给 `load` 处理。`load` 先看当前平台的平台文件，存在就直接读它，否则用原文件。这一步就是“平台文件覆盖基础文件”。`?raw`、`?url` 这类查询参数导入和资产文件在解析时选择平台文件，再交给后续插件读取。
3. 原路径解析不到，按平台优先级依次拼接平台名再解析。解析到就用平台文件。非文件查询的小程序端 `.vue`、`.nvue` 和 `.uvue` 文件去掉平台后缀；其他情况返回拼接后的结果。

两条路都失败时构建报错。报错带「缺少基础实现」，与 Vite 默认的 `Cannot find module` 区分：

```text
缺少基础实现：无法解析 "/abs/src/platform/greeting"。基础文件不存在，当前平台 mp-weixin 的文件 "/abs/src/platform/greeting.mp-weixin" 也不存在。
```

有多个平台名时，报错列出全部平台文件和平台名。

能拿到导入方时（`resolveId` 路径），报文末尾会追加 `导入方：…`；`requireResolve` 补丁路径拿不到导入方，只有前面两句。

只给项目内的文件报这个错：`resolveId` 路径看相对路径和绝对路径，`requireResolve` 补丁路径看绝对路径。包名解析失败保留原错误。

### 基础文件和平台文件

两种文件同时存在时，平台文件覆盖基础文件，文件内容整个换掉。存在多个候选平台文件时，优先级高的平台文件覆盖优先级低的平台文件。导入不用写平台后缀：

```mermaid
flowchart LR
    import["import pages/index"] --> exists{"有当前平台的平台文件吗"}
    exists -->|"有"| platform["用优先级最高的平台文件"]
    exists -->|"没有"| base["用 index.vue"]
    exists -->|"两边都没有"| error["报缺少基础实现"]
```

```ts
// 磁盘上只有 utils/test.h5.ts 和 utils/test.mp-weixin.ts
import { sum } from '@/utils/test'
```

只有平台文件、没有基础文件时可以解析，前提是当前平台有自己的文件。换到没有对应文件的平台构建，就会报上面那个错，所以建议至少留一份基础实现。

### 小程序里的 vue 文件

小程序端（`UNI_PLATFORM` 以 `mp-` 开头）导入 `.vue`、`.nvue` 和 `.uvue` 时，如果基础文件不存在、只匹配到平台文件，插件返回去掉平台后缀的模块路径。这样用户导入的模块不会按平台文件名命名。带 `?raw`、`?url` 等查询参数的导入保留平台文件名，交给后续插件读取。

页面入口的路径由 `normalizePagePath` 返回。页面文件匹配到平台文件时，页面产物仍按平台文件命名，例如 `pages/index.mp-weixin.wxml`。其他平台的文件返回拼接后的解析结果。

### 与 @uni-helper/vite-plugin-uni-pages 一起使用

`@uni-helper/vite-plugin-uni-pages`（`^0.6.1` 或 `^0.7.0`）在 `configResolved` 里按插件名 `vite-plugin-uni-platform` 认出本插件，自己过滤掉带其他平台后缀的页面并把后缀剥掉（`pages/index.h5.vue` 生成 `/pages/index`），不需要再写 `onBeforeWriteFile`。

```ts
import Uni from '@uni-helper/plugin-uni'
import UniPages from '@uni-helper/vite-plugin-uni-pages'
import UniPlatform from '@uni-helper/vite-plugin-uni-platform'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [
    UniPlatform(),
    UniPages(),
    Uni(),
  ],
})
```

uni-pages 只按插件名识别，所以本插件不能被改名，也不能被别的插件包一层，否则它认不出来，`pages.json` 里会混进其他平台的页面。两者在插件列表里的先后顺序没有要求。

用 uni-pages 的 `prepare()` 提前生成页面配置时，`platformSuffix` 必须和插件列表一致：

```ts
export default defineConfig(async () => ({
  plugins: [
    await UniPages().prepare({ platformSuffix: true }),
    UniPlatform(),
    Uni(),
  ],
}))
```

### 用 TypeScript 检查没有实体文件的导入

`@/utils/test` 在磁盘上没有对应文件，`tsc` 找不到它。给类型检查补一个声明就行，playground 里的 `src/utils/test.d.ts` 就是这么做的：

```ts
export declare const sum: (a: number, b: number) => string
```

## API 参考

### VitePluginUniPlatform(options?)

创建插件实例，具名导出和默认导出都有。插件名是 `vite-plugin-uni-platform`，`enforce: 'pre'`。

| 选项 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `include` | `FilterPattern` | `'**/*'` | 参与替换的文件，交给 Vite 的 `createFilter` |
| `exclude` | `FilterPattern` | `[/[\\/]node_modules[\\/]/, /[\\/]\.git[\\/]/]` | 跳过的文件，同样是 `createFilter` 规则 |

```ts
UniPlatform({
  include: 'src/**/*',
  exclude: [/[\\/]node_modules[\\/]/, /[\\/]dist[\\/]/],
})
```

`resolveId` 先看导入本身是否已带当前平台后缀。带了就直接放行。否则先走默认解析。默认解析失败时，插件按平台优先级依次把平台名插进文件名重试。解析结果要过 `include` / `exclude`。`load` 对不带后缀的 id 按平台优先级拼出 `{name}.{platform}{ext}`。文件存在时返回它的内容。

## 参与贡献

欢迎提交 Pull Request，请阅读 [CONTRIBUTING.md](./CONTRIBUTING.md) 了解开发与提交规范。

## 许可证

[MIT](https://github.com/uni-helper/vite-plugin-uni-platform/blob/main/LICENSE)
