# 砼砼的AI网关

为 Pi Roam 接入喜鹊（Magpie）网关。插件与供应商类型标识为 `tosspig.tsgw`，供应商 kind 为 `tosspig.tsgw.provider`。

## 使用

1. 在目标位置的 Settings 中新建模型供应商，选择“砼砼的AI网关”。
2. 在 Pi 登录表单中输入 HTTPS 网关地址和 API 密钥。地址可带 `/v1`，本机回环地址也可使用 HTTP。创建时会读取模型目录并通过 Pi Secrets 保存凭据。
3. 在会话模型选择器中选择聊天模型。System One 分类模型由 Pi 的 `classify` 工具使用。图片模型由 `generate_images` 使用，支持单张 PNG 生成，目录明确支持图片输入时可用参考图编辑。图片价格未登记，估算值为零不代表免费。视频、音频等其他目录条目目前不注册。
4. 在供应商设置中手动刷新目录或修改过滤规则。供应商被持有时，目录满 24 小时自动刷新，普通失败后 15 分钟再检查。先应用“排除”，再恢复“优先保留”匹配项。只启用指定模型时，在“排除”填写 `*`，再在“优先保留”填写对应 ID。可按完整渠道 ID 或静态模型 ID 匹配，支持末尾 `*`。

每个实例绑定一个网关地址。更换密钥时在原地址重新登录，更换地址时新建供应商。网络错误时保留上次成功的目录，目录返回 HTTP 401 时停止授权并要求重新登录。

模型须同时符合厂商静态规格和网关目录。请求保留目录返回的完整 ID，按模型选择 Pi 已提供的协议。费用使用模型定义中的参考估价，实际扣费以网关账单为准。

## 开发

使用满足 `package.json` 要求的 Node.js 及对应版本的 Pi Roam。若 npm 源缺少该版本，请参阅 Pi Roam 官方 `pi:writing-plugins` 第 10 节的本地发布包流程。

```sh
npm install --ignore-scripts
npm run format
npm run check
npm test
npm run test:page
```

在使用 systemd 的 Linux 上，两类测试共用用户级临时服务 `pi-tsgw-roam-tests.service`，需要可用的用户管理器。该服务限制整个测试组的内存和运行时间，同时启动的第二次测试会被拒绝。其他环境使用 Node 堆限制和超时保护，缺少同等的整组内存限制。
