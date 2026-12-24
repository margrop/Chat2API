# 08 · 日志、健康监控与自动签到

## 从一次失败的聊天查起

1. 记下时间、客户端和模型。进入 **仪表盘** 刷新，查看活跃账户、成功率、平均响应时间和最近活动。
2. 打开 **日志 → 请求日志**，刷新并按结果筛选。查看对应时间的模型、状态、错误和耗时。若没有记录，先检查请求是否到达目标服务器、认证是否通过，以及是否开启持久化。
3. 用同一模型发一条不含附件和工具的短消息。如果成功，逐项恢复原来的选项；如果失败，查 [错误对照表](https://github.com/margrop/Quota2API/wiki/FAQ)。

![请求日志：按结果筛选和刷新，清空前先保留诊断信息](https://raw.githubusercontent.com/wiki/margrop/Quota2API/images/logs.png)

## 控制日志的内容和大小

在 **设置 → 数据** 配置日志级别、保留天数和数量。结构化请求日志有独立的持久化开关和上限，上限设为 0 可禁用存储。排查时先保留基本信息，只有需要查看消息结构时才短时打开「保存请求体与响应体」，完成后关闭。

![数据设置：日志上限、请求体和响应体、敏感信息脱敏及配置导入导出](https://raw.githubusercontent.com/wiki/margrop/Quota2API/images/settings1.png)

开启敏感信息脱敏，并在 **设置 → 安全** 检查日志脱敏选项。即使令牌被遮盖，正文里仍可能有私人信息。分享日志前删除正文、真实主机名、邮箱、Cookie、Authorization 和 Webhook 地址。配置导出文件同样按敏感数据保存。

## 健康检查与告警

进入 **设置 → 健康监控**，开启定期检查，设置检查间隔、相同异常告警冷却时间并保存。点「立即检查全部账号」，核对渠道数量及异常账号。配置 Webhook 后，用「测试 Webhook」验证接收端是否实际收到通知，再启用告警。

![健康监控：检查周期、告警冷却、Webhook 及手动检查](https://raw.githubusercontent.com/wiki/margrop/Quota2API/images/settings5.png)

| GET 路径 | 检查什么 | 如何使用 |
| --- | --- | --- |
| `/health` | 代理状态、运行时间和统计 | 读取 `status`，区分 running 与 stopped |
| `/api/health` | 渠道账户健康情况 | 正常时 200，存在异常账号时 503；同时检查总数 |
| `/api/health?refresh=true` | 主动更新账户检查 | 修复凭证后手动复核，避免频繁触发 |

例如在 [API 实例](https://github.com/margrop/Quota2API/wiki/API) 已配置地址的终端执行 `curl -i "$QUOTA2API_ORIGIN/api/health"`。0 / 0 也可能显示正常；有异常账号也不代表其他渠道全部不可用。这些接口不能证明某个模型能生成回复。

## 自动签到

![自动签到：立即执行、启动后补签、扫描间隔和随机抖动](https://raw.githubusercontent.com/wiki/margrop/Quota2API/images/settings4.png)

1. 在 **设置 → 自动签到** 查看支持的渠道。部分平台还需要单独的网页 Cookie 或账户令牌，见 [凭证表](https://github.com/margrop/Quota2API/wiki/Accounts)。
2. 先点「立即全部签到」，核对每个账户的结果和上游额度。若平台不支持，正常聊天也不代表可以签到。
3. 启用调度器，按需开启启动后补签。扫描间隔为 15–1440 分钟，可先用 120 分钟；随机抖动为 0–60 分钟。保存后检查下次计划时间。
4. 扫描按业务日去重，并非每轮都能领取。执行依赖后台服务持续运行；桌面应用完全退出后不会继续扫描。

---

[目录](https://github.com/margrop/Quota2API/wiki/Home) · [上一页：代理设置与会话管理](https://github.com/margrop/Quota2API/wiki/Proxy) · [下一页：安装、备份与升级](https://github.com/margrop/Quota2API/wiki/Install)
