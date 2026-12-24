Quota2API（群晖套件）
====================

本套件通过 Container Manager 管理 Docker 容器，服务端运行在 ghcr.io/margrop/quota2api 镜像中；
正式发布版套件内置对应架构镜像，安装时无需联网拉取。
需要 DSM 7.2.1 及以上，安装前请先在套件中心安装 Container Manager。

- 容器：Container Manager「项目」中的 quota2api，随套件启停
- 端口：8080（主机）→ 8080（容器），同时提供 Web 管理面板与 /v1 OpenAI 兼容 API
- 数据：套件数据目录 /volumeN/@appdata/quota2api（映射至容器内 /data）
- 升级：套件中心升级套件后，容器会按新镜像重建，已有账号与配置保留
- 卸载：移除容器但保留数据目录，重装后可继续使用
