# Quota2API 中文使用手册

Quota2API（基于 Chat2API fork 并持续演进，官方网站：[quota2api.margrop.net](https://quota2api.margrop.net/)）把多个 AI 供应商的账户接到一个 OpenAI 兼容地址。管理员在网页里维护账户和模型；使用者在聊天软件里填入 **Base URL、API Key、模型 ID** 即可。

**已拿到接入信息？** 直接看 [连接聊天客户端](https://github.com/margrop/Quota2API/wiki/Clients)。**第一次管理服务？** 从 [首次配置](https://github.com/margrop/Quota2API/wiki/Start) 开始。还没安装请看 [安装与维护](https://github.com/margrop/Quota2API/wiki/Install)。

![仪表盘：查看代理状态、账户和最近活动](https://raw.githubusercontent.com/wiki/margrop/Quota2API/images/dashboard.png)

## 按任务查找

| 我想做什么 | 阅读 |
| --- | --- |
| 登录、切换中文、确认服务可用 | [01 · 首次配置](https://github.com/margrop/Quota2API/wiki/Start) |
| 接入供应商、选择凭证、维护多个账户 | [02 · 供应商与账户](https://github.com/margrop/Quota2API/wiki/Accounts) |
| 创建、分发和停用密钥 | [03 · API Key 与权限](https://github.com/margrop/Quota2API/wiki/Keys) |
| 配置 Cherry Studio、Open WebUI 或其他客户端 | [04 · 客户端接入](https://github.com/margrop/Quota2API/wiki/Clients) |
| 用 curl、Python 发消息，接收流式回复 | [05 · API 实例](https://github.com/margrop/Quota2API/wiki/API) |
| 选择 auto、设置别名、搜索、思考和工具 | [06 · 模型与工具](https://github.com/margrop/Quota2API/wiki/Models) |
| 调整负载均衡、超时、对话记录和上下文 | [07 · 代理与会话](https://github.com/margrop/Quota2API/wiki/Proxy) |
| 查日志、设置签到与异常告警 | [08 · 日常运维](https://github.com/margrop/Quota2API/wiki/Operations) |
| 安装、迁移、备份、升级、回滚 | [09 · 安装与维护](https://github.com/margrop/Quota2API/wiki/Install) |
| 排查连接、认证、模型和回复问题 | [10 · 故障排查](https://github.com/margrop/Quota2API/wiki/FAQ) |

## 先认清两个地址

以 **同一台机器** 上的默认 Web 部署为例：

- 管理页面：`http://127.0.0.1:8080/#/`，供浏览器打开。
- 客户端 Base URL：`http://127.0.0.1:8080/v1`，供程序调用。

在手机、另一台电脑或容器里，`127.0.0.1` 指向它自己。请把主机和端口换成管理员提供的地址。截图中端口为演示值。

本手册对应 Web v1.6.0 中文界面，使用隔离演示数据。不同版本、账号权益及上游服务可能影响选项和模型。可在 **关于** 查看当前版本。

[项目仓库](https://github.com/margrop/Quota2API) · [发布版本](https://github.com/margrop/Quota2API/releases) · [反馈问题](https://github.com/margrop/Quota2API/issues)
