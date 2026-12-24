# 04 · 连接聊天客户端

请管理员提供地址、客户端密钥和至少一个已测试的模型名。普通用户无需登录 Quota2API 管理页。

| 客户端字段 | 填写内容 |
| --- | --- |
| 类型 / Protocol | OpenAI 兼容，选择 Chat Completions |
| 名称 | 自定义，例如 Quota2API |
| API 地址 / Base URL | 例如 `http://127.0.0.1:8080/v1` |
| API Key | 管理员分发的密钥；若明确未开启认证且软件强制必填，可填 `unused` |
| 模型 ID | 复制 `/v1/models` 的 `data[].id`，保留大小写；若列出 `auto` 可用它自动选择 |

## 地址怎么填

假设浏览器地址是 `https://ai.example.org/#/models`。去掉 `/#/models` 后按客户端拼接方式选择：

| 软件会自动追加 | 应填写 |
| --- | --- |
| `/chat/completions` | `https://ai.example.org/v1` |
| `/v1/chat/completions` | `https://ai.example.org` |
| 不追加，要求完整对话接口 | `https://ai.example.org/v1/chat/completions` |

最终请求路径必须只有一个 `/v1`。浏览器的 `#/` 是网页路由，不能带进 API 地址。若管理员提供了反向代理子路径，请保留它。

## Cherry Studio

1. 打开设置中的模型服务，新增服务，选择 OpenAI 或 OpenAI 兼容类型，命名为 Quota2API。
2. 填入密钥和地址，查看软件预览的请求 URL，按上表调整。启用此服务。
3. 在模型管理里获取列表并添加需要的模型。若软件不能拉取列表，手动添加管理员给出的模型 ID，显示名称可自定义。
4. 回到助手，新建话题，明确切换到刚添加的模型。先关闭工具、知识库和联网插件，发送一句短问题。收到回复后再逐项开启附加功能。

## Open WebUI

1. 管理员进入管理面板的连接设置，在 OpenAI API 连接中添加一条，填写以 `/v1` 结尾的地址和密钥，保存并验证。
2. 从 **Open WebUI 所在服务器或容器** 测试连接。若两个容器在同一 Docker 网络，且 Quota2API 的服务名是 `quota2api`，可填 `http://quota2api:8080/v1`。它与浏览器所在电脑的地址可能不同。
3. 刷新模型选择器，选中目标模型并新建聊天。普通用户看不到模型时，再检查 Open WebUI 的模型访问权限。

## 其他软件与编程助手

优先选支持自定义 Base URL 的 OpenAI Chat Completions 模式。仅支持 Responses API 或 Anthropic Messages 的客户端不能只靠替换地址接入。工具调用还需检查 [模型与工具](https://github.com/margrop/Quota2API/wiki/Models)。各客户端的菜单名称随版本不同，以最终发出的请求为准。

![模型列表：按供应商筛选，复制选中或复制全部；图中仅有映射示例](https://raw.githubusercontent.com/wiki/margrop/Quota2API/images/models.png)

若连接测试报错，先用 [curl](https://github.com/margrop/Quota2API/wiki/API) 在同一网络环境验证。curl 正常而软件失败时，比较路径、密钥、模型 ID 和请求协议。

---

[目录](https://github.com/margrop/Quota2API/wiki/Home) · [上一页：API Key 与权限](https://github.com/margrop/Quota2API/wiki/Keys) · [下一页：OpenAI 兼容 API 实例](https://github.com/margrop/Quota2API/wiki/API)
