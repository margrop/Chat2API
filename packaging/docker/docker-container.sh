#!/bin/sh
# 威联通 QPKG 的 Docker 容器控制脚本。
# 调用方先设置 QUOTA2API_IMAGE_TAG、QUOTA2API_DATA_DIR，再 source 本文件；
# 套件内置镜像时另设 QUOTA2API_IMAGE_ARCHIVE（docker save 导出的 gzip 归档）。
# 注意：本文件会被 qinstall.sh（经 package_routines）和 quota2api.sh source，
# 严禁在顶层执行 set -e / set -u，以免污染 qinstall.sh 的 shell 选项。

QUOTA2API_CONTAINER_NAME="${QUOTA2API_CONTAINER_NAME:-quota2api}"
QUOTA2API_HOST_PORT="${QUOTA2API_HOST_PORT:-8080}"
QUOTA2API_IMAGE_TAG="${QUOTA2API_IMAGE_TAG:?QUOTA2API_IMAGE_TAG 未设置}"
QUOTA2API_IMAGE="${QUOTA2API_IMAGE:-ghcr.io/margrop/quota2api:${QUOTA2API_IMAGE_TAG}}"

quota2api_docker_bin() {
    if command -v docker >/dev/null 2>&1; then
        command -v docker
        return 0
    fi
    if [ -x /sbin/getcfg ]; then
        cs_dir="$(/sbin/getcfg container-station Install_Path -f /etc/config/qpkg.conf 2>/dev/null || true)"
        if [ -n "${cs_dir}" ] && [ -x "${cs_dir}/bin/docker" ]; then
            printf '%s\n' "${cs_dir}/bin/docker"
            return 0
        fi
    fi
    for candidate in \
        /usr/local/bin/docker \
        /usr/bin/docker \
        /var/packages/ContainerManager/target/usr/bin/docker \
        /share/CACHEDEV1_DATA/.qpkg/container-station/bin/docker \
        /share/CACHEDEV2_DATA/.qpkg/container-station/bin/docker \
        /share/CACHEDEV3_DATA/.qpkg/container-station/bin/docker; do
        if [ -x "${candidate}" ]; then
            printf '%s\n' "${candidate}"
            return 0
        fi
    done
    return 1
}

quota2api_docker() {
    docker_bin="$(quota2api_docker_bin)" || {
        echo "未找到 docker CLI，请先安装 Container Station（威联通）或 Container Manager（群晖）" >&2
        return 1
    }
    "${docker_bin}" "$@"
}

# 数据目录必须落在卸载套件不会删除的持久化共享目录；QPKG 安装目录会被卸载清理
quota2api_resolve_data_root() {
    share_root="${QUOTA2API_SHARE_ROOT:-/share}"
    if [ -d "${share_root}/Container" ]; then
        printf '%s\n' "${share_root}/Container/quota2api"
        return 0
    fi
    if [ -d "${share_root}/Public" ]; then
        printf '%s\n' "${share_root}/Public/quota2api"
        return 0
    fi
    echo "未找到 Container 或 Public 共享目录，无法定位持久化数据目录；请先创建其中一个共享文件夹。" >&2
    return 1
}

quota2api_ensure_dirs() {
    mkdir -p "${QUOTA2API_DATA_DIR}"
}

quota2api_ensure_encryption_key() {
    if [ -s "${QUOTA2API_DATA_DIR}/.encryption-key" ]; then
        return 0
    fi
    if command -v openssl >/dev/null 2>&1; then
        openssl rand -hex 32 > "${QUOTA2API_DATA_DIR}/.encryption-key"
    else
        head -c 32 /dev/urandom | base64 | tr -d '\n\r' > "${QUOTA2API_DATA_DIR}/.encryption-key"
    fi
    chmod 600 "${QUOTA2API_DATA_DIR}/.encryption-key"
}

quota2api_has_image() {
    quota2api_docker image inspect "${QUOTA2API_IMAGE}" >/dev/null 2>&1
}

quota2api_ensure_image() {
    if quota2api_has_image; then
        return 0
    fi
    if [ -n "${QUOTA2API_IMAGE_ARCHIVE:-}" ] && [ -s "${QUOTA2API_IMAGE_ARCHIVE}" ]; then
        quota2api_docker load -i "${QUOTA2API_IMAGE_ARCHIVE}" >/dev/null || echo "加载内置镜像失败，改为联网拉取" >&2
        if quota2api_has_image; then
            return 0
        fi
    fi
    quota2api_docker pull --quiet "${QUOTA2API_IMAGE}" >/dev/null
}

quota2api_prune_old_images() {
    repo="${QUOTA2API_IMAGE%:*}"
    for old in $(quota2api_docker images --format '{{.Repository}}:{{.Tag}}' "${repo}" 2>/dev/null); do
        if [ "${old}" != "${QUOTA2API_IMAGE}" ]; then
            quota2api_docker rmi "${old}" >/dev/null 2>&1 || true
        fi
    done
}

quota2api_wait_health() {
    attempt=0
    while [ "${attempt}" -lt 90 ]; do
        health="$(quota2api_docker inspect -f '{{.State.Health.Status}}' "${QUOTA2API_CONTAINER_NAME}" 2>/dev/null || true)"
        if [ "${health}" = "healthy" ]; then
            return 0
        fi
        if [ "${health}" = "unhealthy" ]; then
            echo "容器健康检查失败，最近日志：" >&2
            quota2api_docker logs --tail 20 "${QUOTA2API_CONTAINER_NAME}" >&2 || true
            return 1
        fi
        if command -v curl >/dev/null 2>&1 && curl -sf "http://127.0.0.1:${QUOTA2API_HOST_PORT}/health" >/dev/null 2>&1; then
            return 0
        fi
        if command -v wget >/dev/null 2>&1 && wget -q -O- "http://127.0.0.1:${QUOTA2API_HOST_PORT}/health" >/dev/null 2>&1; then
            return 0
        fi
        running="$(quota2api_docker inspect -f '{{.State.Running}}' "${QUOTA2API_CONTAINER_NAME}" 2>/dev/null || echo false)"
        if [ "${running}" != "true" ]; then
            echo "容器已退出，最近日志：" >&2
            quota2api_docker logs --tail 20 "${QUOTA2API_CONTAINER_NAME}" >&2 || true
            return 1
        fi
        sleep 1
        attempt=$((attempt + 1))
    done
    echo "健康检查超时，容器仍在运行" >&2
    return 0
}

quota2api_start_container() {
    quota2api_ensure_dirs || return 1
    quota2api_ensure_encryption_key || return 1
    quota2api_ensure_image || return 1
    enc_key="$(cat "${QUOTA2API_DATA_DIR}/.encryption-key" 2>/dev/null || true)"
    quota2api_docker rm -f "${QUOTA2API_CONTAINER_NAME}" >/dev/null 2>&1 || true
    quota2api_docker run -d \
        --name "${QUOTA2API_CONTAINER_NAME}" \
        --restart unless-stopped \
        --log-opt max-size=10m \
        --log-opt max-file=3 \
        -p "${QUOTA2API_HOST_PORT}:8080" \
        -v "${QUOTA2API_DATA_DIR}:/data" \
        -e QUOTA2API_PORT=8080 \
        -e QUOTA2API_HOST=0.0.0.0 \
        -e QUOTA2API_DATA_DIR=/data \
        -e QUOTA2API_PROXY_AUTO_START=true \
        -e "QUOTA2API_ENCRYPTION_KEY=${enc_key}" \
        "${QUOTA2API_IMAGE}" >/dev/null || return 1
    quota2api_prune_old_images
    quota2api_wait_health
}

quota2api_stop_container() {
    if quota2api_docker inspect "${QUOTA2API_CONTAINER_NAME}" >/dev/null 2>&1; then
        quota2api_docker stop -t 20 "${QUOTA2API_CONTAINER_NAME}" >/dev/null 2>&1 || true
        quota2api_docker rm -f "${QUOTA2API_CONTAINER_NAME}" >/dev/null 2>&1 || true
    fi
}

quota2api_status_container() {
    running="$(quota2api_docker inspect -f '{{.State.Running}}' "${QUOTA2API_CONTAINER_NAME}" 2>/dev/null || echo false)"
    [ "${running}" = "true" ]
}
