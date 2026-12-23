# @margrop/chat2api

Chat2API Web 版与 OpenAI 兼容 API 代理服务端，与 Chat2API 桌面客户端共享同一套前后端代码。

项目主页：<https://github.com/margrop/Chat2API>

## 安装与启动

需要 Node.js 18.18 及以上（推荐 Node.js 20 / 24）。

```bash
npm install -g @margrop/chat2api
chat2api                                      # 默认监听 0.0.0.0:8080
chat2api --port 8080 --host 127.0.0.1 --data-dir ~/.chat2api --password "your-password"
chat2api version                              # 显示版本
chat2api help                                 # 显示帮助
```

启动后：
- Web 管理面板：`http://127.0.0.1:8080/`
- OpenAI 兼容 API：`http://127.0.0.1:8080/v1`
- 健康检查：`http://127.0.0.1:8080/health`、`http://127.0.0.1:8080/api/health`

## 命令行参数与环境变量

| 参数 | 环境变量 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `-p, --port <端口>` | `CHAT2API_PORT` / `PORT` | `8080` | Web UI 与代理 API 统一监听端口 |
| `-H, --host <地址>` | `CHAT2API_HOST` / `HOST` | `0.0.0.0` | 监听地址 |
| `-d, --data-dir <目录>` | `CHAT2API_DATA_DIR` | `~/.chat2api` | 配置、账号凭据与日志持久化目录 |
| `--password <密码>` | `CHAT2API_WEB_PASSWORD` | 空 | Web 管理面板访问密码（暴露公网时强烈建议配置） |
| `--encryption-key <密钥>` | `CHAT2API_ENCRYPTION_KEY` | 空 | 启用 AES-256-GCM 凭据加密 |

## English

`@margrop/chat2api` packages the standalone Chat2API Web UI and OpenAI-compatible API proxy built from the same codebase as the Electron desktop app.

```bash
npm install -g @margrop/chat2api
chat2api --port 8080 --host 0.0.0.0 --password "your-password"
```

Open `http://127.0.0.1:8080/` for the Web UI and point OpenAI-compatible clients to `http://127.0.0.1:8080/v1`.
