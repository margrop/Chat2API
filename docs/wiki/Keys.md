# 03 · API Key 与权限

## 四种凭证分别给谁

| 凭证 | 填在哪里 | 用途 |
| --- | --- | --- |
| Web 管理密码 | 浏览器登录页 | 进入控制台，服务器通过 `QUOTA2API_WEB_PASSWORD` 配置 |
| 供应商 Token / Cookie | 供应商 → 添加账户 | Quota2API 访问上游平台 |
| Quota2API API Key | 聊天软件、脚本 | 调用 `/v1` 接口 |
| 管理 API 密钥 | 管理脚本 | 调用 `/v0/management` 接口 |

设置网页密码不会自动开启 API Key 认证；开启 API Key 认证也不会给控制台设密码。

![API Key 页面：顶部是全局认证，下方是各个客户端的密钥](https://raw.githubusercontent.com/wiki/margrop/Quota2API/images/api-keys.png)

## 创建第一把密钥

1. 打开 **API Key → 新建 API Key**，填写便于辨认的名称，例如 `laptop-cherry`，点「创建」。
2. 在列表找到该行，确认开关已启用，复制密钥，粘贴到客户端 API Key 栏。该栏通常只填密钥本身，客户端会添加 `Bearer` 前缀。
3. 打开页面顶部的「启用认证」，确认状态变为已启用。若服务已有用户，提前给每个客户端配置好密钥。
4. 按 [API 实例](https://github.com/margrop/Quota2API/wiki/API) 查询模型。带正确密钥应返回列表；去掉认证头再试，应返回 401。若两次都成功，检查全局开关以及访问的是否为同一实例。

![新建 API Key：用名称区分设备或应用](https://raw.githubusercontent.com/wiki/margrop/Quota2API/images/api-keys0.png)

**全局认证关闭**时，即使列表里已有密钥，访问者仍可不带密钥调用。**全局认证开启**时，只有启用中的有效密钥可以调用。为每个应用单独建一把，便于单独撤销；不要将名称当作模型权限或限额规则。

## 替换密钥

先建新密钥 → 更新客户端 → 验证能对话 → 停用旧密钥 → 确认没有遗漏后删除。若密钥已经泄露，立即停用旧密钥再换发。不要把密钥放在网址、截图、公开仓库或反馈帖里。

## 仅管理员：管理 API

需要脚本管理时，在 **设置 → 管理 API** 启用并配置专用密钥。下面只查询代理状态，`QUOTA2API_ORIGIN` 为不带 `/v1` 的服务根地址，`QUOTA2API_ADMIN_SECRET` 从安全位置读取。

```bash
curl -sS "$QUOTA2API_ORIGIN/v0/management/proxy/status" \
  -H "X-Management-Secret: $QUOTA2API_ADMIN_SECRET"
```

也支持 `Authorization: Bearer <管理密钥>`。不用管理接口时可保持关闭。此密钥不能分发给聊天客户端。

---

[目录](https://github.com/margrop/Quota2API/wiki/Home) · [上一页：供应商与账户](https://github.com/margrop/Quota2API/wiki/Accounts) · [下一页：连接聊天客户端](https://github.com/margrop/Quota2API/wiki/Clients)
