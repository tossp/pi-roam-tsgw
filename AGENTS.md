# AGENTS.md — pi-tsgw-roam

本文件记录本仓库的长期开发边界和维护约定。它不替代 Pi Roam 官方文档，也不把尚未确认的迁移方案写成实现规则。

## 项目定位

本项目是 Pi Roam 插件，供应商标识为 `tosspig.tsgw`，显示名称为“砼砼的 AI 网关”。网关基于喜鹊（Magpie），当前地址和凭据由 Pi Roam 的 provider 与 Secrets 机制管理。

`../pi-tsgw` 是旧 Pi coding-agent 扩展的功能需求和行为参考。它不作为本项目的目录或宿主 API 模板。实现必须依据 Pi Roam 官方文档、本机安装包源码和当前插件测试重新设计。

## 目录布局

根目录保留 Pi Roam 官方 facet 入口。入口文件负责组合功能模块，不堆积具体业务实现：

```text
.
├── plugin.json
├── package.json
├── tsconfig.json
├── biome.json
├── plugin.ts
├── contract.ts
├── server.ts
├── worker.ts
├── web.tsx
├── src/
│   ├── messages.ts
│   ├── provider/
│   │   ├── catalog/
│   │   ├── models/
│   │   │   ├── vendors/
│   │   │   └── adapter/
│   │   ├── credential.ts
│   │   └── index.ts
│   ├── tools/
│   │   ├── audio/
│   │   ├── dav/
│   │   ├── delegation/
│   │   ├── email/
│   │   ├── images/
│   │   ├── search/
│   │   └── video/
│   └── magpie/
├── skills/
└── test/
    ├── provider/
    ├── tools/
    └── magpie/
```

目录职责如下：

- `plugin.ts` 只声明插件身份和命名空间。
- `contract.ts` 作为公共契约出口，聚合对外公开的 kind、interface、view 和稳定标识。具体契约按功能放在对应目录，外部代码只依赖 `package.json` 声明的出口。
- `server.ts` 组合 server facets。服务端实现放在 `src/provider/`、`src/magpie/` 或其他功能目录中。
- `worker.ts` 组合 worker facets、`ModelProviderCode`、`TypedModels` 和 harness 扩展。实际工具实现放在 `src/tools/` 或所属功能目录中。
- `web.tsx` 组合 page、Settings、app、command 和 transcript tool card facets。具体页面组件放在 `src/` 的所属功能目录中。
- `src/messages.ts` 保存插件级共享文本。功能专用文本放在所属功能目录中。
- `src/provider/` 对应旧项目的 `extensions/provider/`，放 Pi model provider 的装配、Secrets/Credential flow、catalog 生命周期、worker 请求代码和 provider 组合代码。
- `src/provider/catalog/` 放网关目录获取、Magpie 请求头、缓存、刷新、恢复和目录状态。
- `src/provider/models/` 对应旧项目的 `extensions/models/`，放 Pi 模型目录、模型定义、能力和过滤逻辑。`vendors/` 按厂商维护模型定义，模型定义同时维护网关模型 ID、上游厂商、协议、价格、能力和限制。价格属于对应的模型定义，不单独建立 `pricing/` 模块。
- `src/provider/models/adapter/` 只放 TSGW 对 Pi provider typed model 或工具所需的最小适配。不得复制 Pi AI 已提供的协议解析、响应解析或认证逻辑。
- `src/tools/` 对应旧项目中独立于 provider 的工具功能，按功能建立 `audio/`、`dav/`、`delegation/`、`email/`、`images/`、`search/` 和 `video/`。工具必须改用 Pi Roam 的 harness、thingTools、switchedTools、command、page 或 transcript tool card 扩展点，不能复制旧宿主的 `registerTool` 实现。
- `src/magpie/` 对应旧项目的 `extensions/magpie/`，只放 Magpie 状态、额度、路由、用量和 tracing 等网关功能。它不实现 Pi provider 或上游协议解析。
- `skills/` 仅在确认 Pi Roam 的 skill 加载机制后使用。未确认前不得把其中的 `SKILL.md` 宣称为已注册能力。
- `test/` 按功能镜像 `src/` 的源码边界，例如 `test/provider/`、`test/tools/` 和 `test/magpie/`。

这套布局复用 `../pi-tsgw` 已经验证过的业务边界。迁移时只替换宿主集成方式，不重新组织这些功能目录。根目录只保留 Pi Roam 官方 facet 入口和项目配置，具体实现统一放在 `src/` 下。目录拆分按功能归属进行，不按“所有 contracts”“所有 servers”“所有 adapters”建立横向目录。

除官方入口和已确认的功能边界外，暂不建立平行的 vault/credentials 存储目录。厂商模型规格属于 `src/provider/models/`，网关调用使用 Pi 已提供的协议实现，密钥使用 Pi provider 与 Secrets。

## Pi Roam 边界

- 遵循 Pi Roam 官方插件布局和 facet 入口，优先使用 `plugin.ts`、`contract.ts`、`server.ts`、`worker.ts`、`web.tsx` 等官方入口。
- 模型 provider 使用 Pi Roam 的 `pi.providers.model-provider`、`ModelDefinitions` 和 `ModelProviderCode` 扩展点。
- chat、image、classifier 分别遵循 Pi 当前的模型类型。Pi 当前没有 embedding、rerank、video、speech 或 transcription 的 typed model 类型，不得把这些类型伪装成已有类型。
- 请求使用喜鹊对外暴露的协议，插件不复制 Pi AI 的协议解析，也不替网关实现上游协议转换。
- 不把 `pi.providers.compatible` 当作 TSGW 的完整实现。它没有 TSGW 所需的动态 catalog 和额外模型类型支持。
- agent tools 使用 Pi Roam 的 `thingTools`、`workspaceTools`、`switchedTools` 或其他官方 harness 扩展点。不得直接复制旧宿主的 `pi.registerTool` 实现。
- 页面操作使用 Pi Roam 的 Settings、page、app、command 和 transcript tool card 扩展点。不得自行建立平行的全局 UI 或命令分发器。
- Pi Roam 官方插件机制当前没有确认随插件自动注册 `skills/<name>/SKILL.md`。在确认加载机制前，不得声称仓库内的 skills 已生效，也不得把旧项目的 `pi.skills` 字段直接复制到本插件 manifest。

## 功能来源和迁移原则

- 旧 `pi-tsgw` 的功能清单包括模型 provider、Magpie 模型目录、价格和能力、图片、分类、视频、音频、搜索、委派、邮件、DAV、agent install、状态、额度、路由、用量、tracing、tools、prompts 和 skills。
- 每项旧功能必须先映射到 Pi Roam 的官方 kind、facet、worker、harness、page、app、command 或 resource 机制，再实现。
- 旧项目的行为和测试可作为验收参考，不能直接决定新项目的架构。
- 网关目录默认请求 `/v1/models`。额外 Magpie 目录通过请求头选择，包括 `X-Magpie-Deciders`、`X-Magpie-Drawers`、`X-Magpie-Videomakers`、`X-Magpie-Serving` 和 `X-Magpie-Prices`。
- 未知模型不能因为出现在网关目录中就自动注册。模型需要经过 Pi 支持的类型、静态规格、能力和用户过滤规则检查。

## 凭据和外部服务

- 网关密钥只通过 Pi Roam 的 provider credential flow 和 Secrets 使用。不得把密钥写入源码、测试 fixture、普通配置文件、缓存、日志、tool result 或文档。
- 不自行实现 vault、密钥存储、认证优先级或凭据迁移。
- 真实网关请求需要明确的测试范围。默认测试使用 mock HTTP 和合成凭据，不访问生产网关。
- 外部请求失败不得自动换模型、自动重试付费请求或改变用户配置。
- 真实 API key 已经出现在对话或命令环境中时，应提醒轮换，后续输出不得回显它。

## 配置、缓存和数据

- Pi provider 的地址、协议、模型和凭据遵循 Pi provider 的配置机制，不另建一套模型 provider 配置文件。
- 插件自己的状态或缓存必须使用 Pi Roam 提供的 agent directory 或 store API，不硬编码 HOME、cwd 或安装路径。
- 配置和缓存需要区分地址、凭据作用域和模型目录版本。地址或凭据变化后不能继续使用不属于当前作用域的目录。
- 已发布数据结构发生变化时，必须增加版本和迁移，并为旧数据增加测试。

## 外部依赖

- `package.json` 是外部依赖的唯一事实来源。不要另建重复的依赖清单文档。
- 核心 provider 优先使用 `@earendil-works/pi-roam/v1*` 的官方导出，不直接添加 `pi-ai`、`pi-coding-agent`、`pi-tui`、`typebox`、React 或 `pi-mcp`。
- 旧 `pi-tsgw` 的 `imapflow`、`nodemailer`、`html-to-text` 和可选的 `davkit` 只在对应邮件或 DAV 功能确认迁移后加入，不作为核心 provider 的预置依赖。
- 每次新增依赖必须直接修改 `package.json`，并在提交说明中说明它对应的功能、运行位置和为什么 Pi Roam 不能替代它。

## 代码和文档

- 使用 TypeScript ESM，依赖 Pi Roam 的 peer dependency 和官方导出路径。
- 不新增协议解析、调度器、认证客户端或通用工具层来复制宿主已有能力。
- 新功能优先放在清晰的功能边界中，避免把所有 provider、目录、工具和页面逻辑堆进一个文件。
- 文档和用户可见文本使用中文。标识符、协议字段、模型名、命令、URL 和外部标准名称保留原文。
- 不新增 barrel export 来掩盖模块边界。公共契约只通过 `package.json` 明确声明的出口提供。

## 验证

在仓库根目录使用 npm。主代理统一串行执行测试，子代理不另起测试进程。专项测试通过 `npm run test:page -- --test-name-pattern=过滤权限` 等方式传参，沿用 `test/run.ts` 的资源保护。测试超时或异常退出后，先核实测试单元和子进程都已退出、内存已回收，再启动下一次测试。

页面测试断言元素消失时，比较 `queryAllBy…(...).length` 和 `0`。避免直接把 DOM 节点交给 Node 断言生成差异，尤其在 `waitFor` 中，失败时可能同步展开 React 引用并耗尽内存。

```sh
npm install --ignore-scripts
npm run format
npm run check
npm test
npm run test:page
```

相关修改至少运行对应范围的测试。涉及 provider、catalog、Secrets、worker 或 page 时，分别增加或更新相应测试。不要把 TypeScript 编译通过、mock HTTP 返回 200 或单个模型调用成功描述成全部模型类型和全部网关能力已经验收。

交付前检查：

```sh
git diff --check
npm run check
npm test
npm run test:page
git status --short
```

不要擅自提交、推送、发布、修改远程网关或删除用户数据。提交和发布需要遵循用户当前授权。
