# 05 · OpenAI 兼容 API 实例

下列命令在同一个 Bash 终端运行。先替换第一行地址。输入密钥时终端不会回显；未启用认证时可以直接回车。Windows 用户可用 WSL 或 Git Bash。

## 1. 检查服务并列出模型

```bash
export QUOTA2API_ORIGIN='http://127.0.0.1:8080'
read -rsp 'Quota2API Key: ' QUOTA2API_KEY
echo
export QUOTA2API_KEY
curl -sS "$QUOTA2API_ORIGIN/health"
curl -sS "$QUOTA2API_ORIGIN/v1/models" \
  -H "Authorization: Bearer $QUOTA2API_KEY"
```

第一条查看代理 `status`；第二条查看 `data` 数组。复制一个 `id`，例如列表中存在的 `auto`。先用具体模型更容易定位上游问题。`owned_by` 为 `model-mapping` 时，还要确认映射目标有活跃账户。

## 2. 一次性返回

将下方 `auto` 换为选中的 ID。如果直接使用 `auto`，先确认管理员已开启 [自动路由](https://github.com/margrop/Quota2API/wiki/Models)。

```bash
export QUOTA2API_MODEL='auto'
curl -sS "$QUOTA2API_ORIGIN/v1/chat/completions" \
  -H "Authorization: Bearer $QUOTA2API_KEY" \
  -H 'Content-Type: application/json' \
  -d "{\"model\":\"$QUOTA2API_MODEL\",\"messages\":[{\"role\":\"user\",\"content\":\"请只回复：连接成功\"}],\"stream\":false}"
```

普通文本回答读取 `choices[0].message.content`。若响应包含 `error`，先看 `error.message` 和 `error.code`。需要查看 HTTP 状态时，在 curl 命令中加 `-i`。

## 3. 流式返回（SSE）

```bash
curl -sS -N "$QUOTA2API_ORIGIN/v1/chat/completions" \
  -H "Authorization: Bearer $QUOTA2API_KEY" \
  -H 'Content-Type: application/json' \
  -d "{\"model\":\"$QUOTA2API_MODEL\",\"messages\":[{\"role\":\"user\",\"content\":\"用三句话介绍杭州\"}],\"stream\":true}"
```

`-N` 关闭 curl 输出缓冲。按 SSE 事件处理 `data:` 行，跳过空行，遇到 `[DONE]` 结束。拼接各段 `choices[0].delta.content`；部分事件只有角色或结束标记，部分模型会另给 `reasoning_content`。不要把整个事件流当成一个 JSON 对象解析。

## 4. Python SDK 与多轮对话

在上述终端执行 `python3 -m pip install -U openai`，将以下内容保存为 `chat_demo.py`，再运行 `python3 chat_demo.py`。示例发出两次请求，第二次显式带上第一轮问答。

```python
import os
from openai import OpenAI

client = OpenAI(
    base_url=os.environ["QUOTA2API_ORIGIN"].rstrip("/") + "/v1",
    api_key=os.environ.get("QUOTA2API_KEY") or "unused",
    timeout=120,
    max_retries=0,
)
model = os.environ["QUOTA2API_MODEL"]
history = [{"role": "user", "content": "我选的城市是杭州。请确认。"}]
first = client.chat.completions.create(model=model, messages=history)
reply = first.choices[0].message.content
if not reply:
    raise RuntimeError("第一轮没有返回文本，请检查模型和请求日志")
print(reply)
second = client.chat.completions.create(
    model=model,
    messages=history + [
        {"role": "assistant", "content": reply},
        {"role": "user", "content": "我刚才选了哪个城市？"},
    ],
    stream=True,
)
for chunk in second:
    if chunk.choices:
        print(chunk.choices[0].delta.content or "", end="", flush=True)
print()
```

预期第二轮能说出「杭州」。若忘记前文，检查客户端实际发送的消息和 [上下文策略](https://github.com/margrop/Quota2API/wiki/Proxy)。完成后可用 `unset QUOTA2API_KEY` 清除当前终端中的密钥变量。

---

[目录](https://github.com/margrop/Quota2API/wiki/Home) · [上一页：连接聊天客户端](https://github.com/margrop/Quota2API/wiki/Clients) · [下一页：模型、路由与工具调用](https://github.com/margrop/Quota2API/wiki/Models)
