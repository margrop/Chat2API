# 06 · 模型、路由与工具调用

## 选具体模型还是 auto

| 目标 | 配置 |
| --- | --- |
| 复现问题、确认某个模型能用 | 直接请求该模型 ID |
| 允许多个平台承接同一个请求名 | 开启参与平台的「Auto 模型」，请求 `auto` |
| 让软件一直使用固定名称，后台可以换模型 | 添加模型映射 |
| 相同模型有多个可用账户 | 配置 [负载均衡](https://github.com/margrop/Quota2API/wiki/Proxy) 或映射的优先账户 |

![供应商卡片：账户管理、Auto 模型开关和默认路由模型](https://raw.githubusercontent.com/wiki/margrop/Quota2API/images/card.png)

**配置 auto**：在供应商卡片打开「Auto 模型」，从「默认路由模型」选择该平台接到 auto 时实际使用的模型。默认取列表第一项。逐个检查参与的平台，保留已验证的目标。重新拉取模型列表，选择 `auto` 测试。它不保证自动挑选最便宜或最强的模型。要保持多轮对话行为一致，可直接指定具体模型。

## 建一个稳定的别名

假设客户端只配置一次 `team-chat`，管理员希望随时切换它背后的模型：

1. 用 [API 实例](https://github.com/margrop/Quota2API/wiki/API) 测通实际模型。
2. 进入 **模型管理 → 模型映射 → 添加映射**。请求模型填 `team-chat`，实际模型从下拉列表选择刚测通的目标。
3. 需要优先走某条渠道时，先选优先供应商，再选优先账户。无偏好保留自动。优先项不适合用作访问权限控制。
4. 点「添加」，客户端刷新列表或手动输入 `team-chat`。发送相同问题，在日志核对结果。更换目标时编辑这条规则即可。

![添加映射：请求模型、实际模型及可选的优先路由](https://raw.githubusercontent.com/wiki/margrop/Quota2API/images/alias.png)

通配符 `*` 可匹配多个名字，例如 `team-*`。测试时请求 `team-docs` 这样的具体名称。尽量避免多条规则匹配同一个名字。恢复默认前先记录现有规则，防止客户端依赖的别名失效。

## 联网搜索、思考与研究

在请求 JSON 中增加对应字段，先单独测试一项。也可使用请求头。客户端已经显式填写对应字段时，代理不会用请求头覆盖。

| 能力 | JSON 示例 | 对应请求头 |
| --- | --- | --- |
| 联网搜索 | `"web_search": true` | `X-Web-Search: true` |
| 思考强度 | `"reasoning_effort": "high"` | `X-Reasoning-Effort: high` |
| 深度研究 | `"deep_research": true` | `X-Deep-Research: true` |

支持程度由上游、账户和适配器决定。思考强度可尝试 `low`、`medium`、`high`。不要随意给模型名拼接后缀；需要 `-think` 或 `-search` 时，先确认列表中确有该名称且目标可用。验证搜索可要求列出近期来源并打开链接核对。

## 工具调用

![工具调用：客户端类型、模式、平台支持情况和测试区](https://raw.githubusercontent.com/wiki/margrop/Quota2API/images/models1.png)

1. 先确认普通文本聊天成功。进入 **模型管理 → 工具调用**，检查供应商支持状态，通用 SDK 可选 **Standard OpenAI Tools**，从「托管自动」开始。
2. 用「运行测试」检查天气工具示例；如提示管理接口未启用或无权限，检查 [管理 API](https://github.com/margrop/Quota2API/wiki/Keys)。测试只覆盖示例，不代表客户端已连接实际工具。
3. 客户端需要声明 `tools`。收到 `message.tool_calls` 后，由客户端验证参数、执行获准的工具，再把该助手消息和带相同 `tool_call_id` 的 `role: tool` 结果一起发回。
4. 如果只出现一段描述工具的文字，先检查客户端类型、工具定义和所选平台，再用高级诊断查看解析结果。调试时优先使用只读工具。

---

[目录](https://github.com/margrop/Quota2API/wiki/Home) · [上一页：OpenAI 兼容 API 实例](https://github.com/margrop/Quota2API/wiki/API) · [下一页：代理设置与会话管理](https://github.com/margrop/Quota2API/wiki/Proxy)
