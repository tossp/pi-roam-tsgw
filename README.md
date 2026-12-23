# TSGW

为 Pi Roam 提供 TSGW 模型目录、协议适配与相关工具集成。

当前已建立 `tsgw` provider 的稳定标识和显示名称。模型目录、认证流程和请求协议适配会在后续阶段逐步加入，现有 counter kind 继续作为插件结构的最小示例。

provider 标识集中定义在 `provider.ts`，可从 `contract.ts` 导入：

```ts
import { TSGW_PROVIDER } from "tosspig-tsgw/contract";
```

## Develop

```sh
npm install --ignore-scripts
npm run format
npm run check
npm test
npm run test:page
```
