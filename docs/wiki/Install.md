# 09 · 安装、备份与升级

已有可访问地址的使用者可跳到 [首次配置](https://github.com/margrop/Quota2API/wiki/Start)。以下操作面向服务管理员。

## 选择安装方式

| 环境 | 建议 |
| --- | --- |
| macOS、Windows、Linux 单机 | 推荐通过下方命令行包管理器（Homebrew / Winget / Scoop / APT）安装，或在 [Releases](https://github.com/margrop/Quota2API/releases) 下载对应安装包。需要内置浏览器登录时选桌面版 |
| 常驻服务器、局域网共享 | Docker Compose，数据目录独立挂载 |
| 群晖、飞牛、威联通 | 若对应版本提供套件，按架构选择 .spk、.fpk 或 .qpkg，核对套件依赖 |
| 已有 Node.js 环境 | 从源码构建 Web 版，或使用仓库说明中的 npm CLI |

## 命令行包管理器安装（桌面端）

- **macOS（Homebrew Cask，Apple Silicon & Intel）**：
  ```bash
  brew tap margrop/tap
  brew install --cask quota2api
  # 后续升级
  brew upgrade --cask quota2api
  ```
- **Windows（Winget）**：
  ```powershell
  winget install margrop.Quota2API
  # 后续升级
  winget upgrade margrop.Quota2API
  ```
- **Windows（Scoop，便携版）**：
  ```powershell
  scoop bucket add margrop https://github.com/margrop/scoop-bucket
  scoop install quota2api
  # 后续升级
  scoop update quota2api
  ```
- **Linux（Debian / Ubuntu APT，支持 `amd64` 与 `arm64`）**：
  ```bash
  curl -fsSL https://blog.margrop.net/apt-repo/KEY.gpg | sudo gpg --dearmor -o /usr/share/keyrings/quota2api.gpg
  echo "deb [signed-by=/usr/share/keyrings/quota2api.gpg] https://blog.margrop.net/apt-repo stable main" | sudo tee /etc/apt/sources.list.d/quota2api.list
  sudo apt update && sudo apt install quota2api
  ```

## 使用仓库自带的 Docker Compose

准备 Git、Docker 和 Compose 插件。新安装时在终端执行：

```bash
git clone https://github.com/margrop/Quota2API.git
cd Quota2API
umask 077
touch .env
chmod 600 .env
```

用编辑器打开 `.env`，填入下列配置。密码换成独立随机值，别提交到 Git。示例按仓库的 [Compose 文件](https://github.com/margrop/Quota2API/blob/main/docker-compose.yml) 编写。

```dotenv
QUOTA2API_PORT=8080
QUOTA2API_WEB_PASSWORD=请替换为随机管理密码
```

如需加密保存 `data.json`，首次启动前再设置 `QUOTA2API_ENCRYPTION_KEY` 为独立高强度随机值并单独备份。它不加密整个日志目录，丢失密钥可能无法恢复数据。

```bash
docker compose pull
docker compose up -d
docker compose ps
docker compose logs --tail 50 quota2api
curl -i http://127.0.0.1:8080/health
```

浏览器打开 `http://127.0.0.1:8080/#/`，输入管理密码。远程使用时替换服务器地址。首次配置 [API Key](https://github.com/margrop/Quota2API/wiki/Keys) 前，将入口限制在可信设备范围内。

- 默认映射为宿主机 `8080` → 容器 `8080`。宿主机端口冲突时改 `.env` 中的 `QUOTA2API_PORT`，再执行 `docker compose up -d`，同步更新客户端地址。
- Compose 将项目目录的 `./data` 挂载到 `/data`，启用 `restart: unless-stopped`，并通过 `QUOTA2API_PROXY_AUTO_START=true` 自动启动代理。确保 Docker 本身随系统启动。
- 需要仅本机访问时，将 Compose 的端口映射改为 `127.0.0.1:8080:8080`。通过反向代理提供外部访问时使用 HTTPS，并限制控制台、管理接口、统计和健康接口的访问范围；普通客户端通常只需 `/v1/`。
- 若镜像无法拉取，可在项目根目录运行 `docker compose up -d --build` 使用本地源码构建。

## 从源码运行 Web 版

使用与 [Dockerfile](https://github.com/margrop/Quota2API/blob/main/Dockerfile) 匹配的 Node.js 主版本，在仓库根目录运行。以下写法只监听本机，并将数据放入独立目录。

```bash
npm ci
npm run build:web
QUOTA2API_HOST=127.0.0.1 QUOTA2API_PORT=8080 QUOTA2API_DATA_DIR="$HOME/.quota2api-web" npm run start:web
```

直接运行时通过进程环境传入密码和加密密钥。桌面开发使用 `npm run dev`，Windows 用 `npm run dev:win`。桌面版的托盘、开机自启、关闭行为在 **设置 → 通用设置** 调整，不控制 Docker。

## 备份与恢复

1. **设置 → 数据 → 导出配置** 可用于保留配置。迁移整机时还要备份持久化目录，不能假定导出文件包含全部账户、日志和密钥。
2. 在 Compose 目录记录当前版本和镜像 ID：`docker compose images`。安排维护窗口，执行下面的命令生成一致的冷备份。先确认磁盘空间充足。
3. 单独安全保存 Compose 文件、环境配置和加密密钥。限制备份读取权限。

```bash
umask 077
docker compose stop quota2api
tar -czf "../quota2api-data-$(date +%Y%m%d-%H%M%S).tar.gz" data
docker compose start quota2api
```

恢复时先停止服务，将当前 data 目录改名保留，解压备份到原 Compose 目录，确认路径为 `./data/data.json`、文件权限和原加密密钥正确，再启动原版本。先在隔离环境试恢复更稳妥。

## 升级与回滚

备份后执行 `docker compose pull`、`docker compose up -d`。检查「关于」版本、账户数量、代理状态、模型列表及一次真实聊天。升级失败时停止新容器，把 Compose 的 image 指向之前保存或可重新拉取的旧版本镜像，恢复配套数据与密钥后再启动。不要仅依赖会变化的 `latest` 标签回滚。

![关于：确认当前版本，找到仓库和问题反馈入口](https://raw.githubusercontent.com/wiki/margrop/Quota2API/images/about.png)

---

[目录](https://github.com/margrop/Quota2API/wiki/Home) · [上一页：日志、健康监控与自动签到](https://github.com/margrop/Quota2API/wiki/Operations) · [下一页：故障排查](https://github.com/margrop/Quota2API/wiki/FAQ)
