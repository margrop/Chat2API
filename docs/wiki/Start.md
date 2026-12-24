# 01 · 从打开管理页到第一条回复

本页适合管理已部署服务的人。普通使用者只需要 [客户端接入](https://github.com/margrop/Quota2API/wiki/Clients)。

## 1. 打开控制台

用浏览器打开管理员提供的地址，若提示密码，输入 Web 管理密码。英文界面进入 **Settings → Appearance → Language** 选择简体中文，或使用顶部语言按钮。侧栏收起时可用左上角按钮展开。

![设置的外观页面：主题、语言、侧边栏](https://raw.githubusercontent.com/wiki/margrop/Quota2API/images/settings.png)

## 2. 确认代理运行

进入 **代理设置 → 状态监控**。看到「运行中」和「停止代理」按钮，表示代理已启动。若已停止，点击启动。Web 管理页在代理停止时仍可访问，所以能打开网页不代表能聊天。

![状态监控：运行状态、端口和请求统计](https://raw.githubusercontent.com/wiki/margrop/Quota2API/images/proxy.png)

## 3. 配置调用权限与账户

1. 进入 **API Key → 新建 API Key**，为第一个客户端命名、创建并复制密钥。开启「启用认证」。已有使用者时，先给他们分发密钥再开启。[密钥详解](https://github.com/margrop/Quota2API/wiki/Keys)
2. 进入 **供应商 → 添加供应商**，选一个已有账户的平台，点「下一步」。Web 版选择「手动输入」，填好必填项，点「验证凭证」，成功后点「添加账户」。[各平台凭证对照](https://github.com/margrop/Quota2API/wiki/Accounts)
3. 确认供应商已启用且有活跃账户。在 **模型管理 → 模型列表** 按供应商筛选，先选一个直接来自该供应商的模型，复制名称。仅看到「模型映射」还不能证明账号可用。

## 4. 完成一次对话

打开 [聊天客户端](https://github.com/margrop/Quota2API/wiki/Clients)，选择 OpenAI 兼容的 Chat Completions，填写服务地址加 `/v1`、刚创建的密钥和复制的模型名。新建对话，发送「请只回复：连接成功」。也可以在终端运行 [API 实例](https://github.com/margrop/Quota2API/wiki/API)。

**验收**：客户端显示了非空的助手回复；在 **日志 → 请求日志** 按时间找到本次请求，核对模型、耗时和结果。若日志未持久化，可直接以收到回复为准。只有模型列表或绿色运行状态时，仍需完成这一步。

失败时按 [故障排查](https://github.com/margrop/Quota2API/wiki/FAQ) 检查。最先记录客户端实际请求的 URL 和 HTTP 状态码。

---

[目录](https://github.com/margrop/Quota2API/wiki/Home) · [下一页：供应商与账户](https://github.com/margrop/Quota2API/wiki/Accounts)
