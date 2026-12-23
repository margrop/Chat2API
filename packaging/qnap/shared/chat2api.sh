#!/bin/sh
# 威联通 QPKG 服务控制：start / stop / status / restart。
# 套件只负责 Docker 容器；数据放在 Container Station 的共享目录下，卸载套件不会删除。
set -eu

QPKG_NAME="chat2api"
QPKG_DIR="${QPKG_DIR:-$(/sbin/getcfg "${QPKG_NAME}" Install_Path -f /etc/config/qpkg.conf 2>/dev/null || true)}"
if [ -z "${QPKG_DIR}" ] || [ ! -d "${QPKG_DIR}" ]; then
    echo "未找到 QPKG 安装目录" >&2
    exit 1
fi

CHAT2API_HOST_PORT=8080
CHAT2API_IMAGE_TAG="$(cat "${QPKG_DIR}/image-tag" 2>/dev/null || echo 0.0.0)"
CHAT2API_IMAGE_ARCHIVE="${QPKG_DIR}/image.tar.gz"

. "${QPKG_DIR}/docker-container.sh"
DATA_ROOT="$(chat2api_resolve_data_root)" || exit 1
CHAT2API_DATA_DIR="${DATA_ROOT}/data"

start() {
    chat2api_start_container
    NAS_HOST="$(hostname -f 2>/dev/null || hostname 2>/dev/null || echo NAS)"
    echo "Chat2API 已启动：http://${NAS_HOST}:8080/"
}

stop() {
    chat2api_stop_container
    echo "stopped"
}

status() {
    if chat2api_status_container; then
        echo "running"
        return 0
    fi
    echo "stopped"
    return 1
}

case "${1:-start}" in
    start) start ;;
    stop) stop ;;
    status) status ;;
    restart) stop; sleep 1; start ;;
    remove) exit 0 ;;
    *) echo "Usage: $0 {start|stop|status|restart|remove}" >&2; exit 1 ;;
esac
