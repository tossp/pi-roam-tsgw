# 外部依赖清单

本文记录 TSGW Pi Roam 插件的外部依赖决策。依赖必须以当前 Pi Roam 官方导出和已确认的功能迁移范围为依据，不从旧 `../pi-tsgw` 的 `package.json` 直接复制。

## 当前依赖

| 包 | package.json 位置 | 作用 | 必要性 |
| --- | --- | --- | --- |
| `@earendil-works/pi-roam` | `peerDependencies`、`devDependencies` | 运行时宿主和插件 API。提供 facet、provider、Secrets、ModelDefinitions、ModelProviderCode、harness、page、command 和测试入口。 | 必要。插件必须使用运行中的 Pi Roam 版本，开发时用同版本检查和测试。 |
| `@biomejs/biome` | `devDependencies` | 格式化和静态检查。 | 必要的开发工具。 |
| `typescript` | `devDependencies` | TypeScript 检查。 | 必要的开发工具。 |
| `@types/node` | `devDependencies` | Node.js 内置模块的类型。 | 当前项目使用 ESM 和 Node 测试命令，需要保留。 |
| `@testing-library/dom` | `devDependencies` | page facet 的 DOM 测试。 | 页面测试需要。 |
| `@testing-library/user-event` | `devDependencies` | 页面交互测试。 | 页面测试需要。 |
| `jsdom` | `devDependencies` | page 测试环境。 | 页面测试需要。 |

## 禁止直接添加的宿主内部包

以下包不应出现在本插件的 `package.json` 中。它们是 Pi Roam 的宿主内部依赖，插件只能通过 Pi Roam 公开的 `@earendil-works/pi-roam/v1*` 导出使用能力。

### `@earendil-works/pi-ai`

Pi Roam 已在 `@earendil-works/pi-roam/v1`、`/v1/server` 和 `/v1/worker` 中重新导出插件需要的 pi-ai 类型和能力，包括模型类型、provider 类型、请求 API 和 typed model 相关类型。

插件应优先使用：

```ts
import type { Model, ImageModel, ClassifierModel } from "@earendil-works/pi-roam/v1";
import { openAICompletionsApi } from "@earendil-works/pi-roam/v1/worker";
```

如果某个 Pi AI 能力没有经过 Pi Roam 官方入口导出，先核对 Pi Roam API 和源码，再决定是否需要官方依赖调整。不得为了复用旧代码直接添加 `@earendil-works/pi-ai`。

### `@earendil-works/pi-coding-agent`

禁止加入依赖。它是旧 Pi coding-agent 宿主的 API，不能作为 Pi Roam 插件实现的宿主接口。旧项目中的 `ExtensionAPI`、`registerProvider`、`registerTool`、`ProviderModelConfig` 和旧生命周期代码需要按 Pi Roam API 重写。

### `@earendil-works/pi-tui`

禁止加入依赖。Pi Roam 页面使用官方 web、Elanor 和 page 扩展点。旧项目的终端状态栏代码不能直接迁移。

### `typebox`

禁止加入依赖。Pi Roam 的 thing、tool 和契约使用官方 schema 构造器。

### `@earendil-works/pi-mcp`

禁止加入依赖。邮件、DAV、搜索和其他工具不能因为旧项目使用 MCP 或旧宿主工具就直接引入 Pi MCP。若某功能在 Pi Roam 中明确落到 MCP API，也应优先使用 Pi Roam 的官方导出或宿主提供的机制。

### React、React DOM、Elanor

不直接加入依赖。Pi Roam 运行时提供页面所需的 React 和 Elanor，插件通过 Pi Roam 的官方导出使用它们。插件不复制宿主前端依赖。

## 迁移具体功能时可能需要的包

这些包不是当前核心 provider 的依赖。只有对应功能获得实现授权并完成 API 映射后才加入 `package.json`。

| 包 | package.json 位置 | 对应旧功能 | 为什么可能必要 | 当前决定 |
| --- | --- | --- | --- | --- |
| `imapflow` | `dependencies` | 邮件 IMAP 读取、搜索、附件和标记 | Pi Roam 没有确认提供 IMAP 客户端。若邮件功能仍由插件直接连接 IMAP，需要它。 | 暂不添加。 |
| `nodemailer` | `dependencies` | 邮件 SMTP 发送 | Pi Roam 没有确认提供 SMTP 客户端。若邮件功能仍由插件直接发送，需要它。 | 暂不添加。 |
| `html-to-text` | `dependencies` | 邮件 HTML 正文转换 | 旧项目的邮件读取结果需要安全的 HTML 到文本转换。仅在邮件功能迁移时加入。 | 暂不添加。 |
| `davkit` | `optionalDependencies` | CalDAV/CardDAV 日历、待办、日记和联系人 | 旧项目把 DAV 协议客户端作为可选能力。只有 Pi Roam 没有等价 API 且确认保留 DAV 工具时才保留可选依赖。 | 暂不添加。 |
| `@types/html-to-text` | `devDependencies` | `html-to-text` 的类型 | 仅当目标版本没有自带类型且邮件代码需要它时加入。 | 暂不添加。 |

这些包属于独立工具功能，不能为了 provider、模型目录或 Magpie 状态提前加入。

## Node.js 内置能力

以下能力使用 Node.js 内置模块，不添加 npm 包：

- `fetch`、`AbortController`、`Headers`、`FormData`、`Blob`
- `node:crypto`
- `node:fs`、`node:fs/promises`
- `node:path`
- `node:test`
- `node:url`

网关 HTTP 请求应优先使用 Pi Roam 或 Pi AI 提供的请求接口。只有官方接口确实无法覆盖的独立工具请求，才使用 Node 内置 `fetch`，并继续遵守 Pi Roam 的权限和凭据边界。

## 依赖添加规则

1. 先确认功能在 Pi Roam 中的官方落点，再添加包。
2. 先查 `@earendil-works/pi-roam/v1*` 是否已经导出所需能力。
3. 运行时插件直接需要的第三方库放在 `dependencies`。
4. 宿主 API 放在 `peerDependencies`，并作为 `devDependencies` 使用同一版本开发。
5. 仅测试和类型检查需要的包放在 `devDependencies`。
6. 可选功能的客户端库才放在 `optionalDependencies`。
7. 不因旧 `pi-tsgw` 的依赖存在就自动迁移。
8. 每次增加依赖时，同步说明它对应的功能、运行位置和不能由 Pi Roam 替代的原因。
