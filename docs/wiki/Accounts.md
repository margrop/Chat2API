# 02 · 供应商与账户

供应商决定请求发往哪个平台，账户提供访问该平台的身份。同一个供应商可以维护多个账户。只在自己管理或信任的实例中填写上游凭证。

## 第一次添加

1. 打开 **供应商**，点击右上角「添加供应商」。搜索平台名称，选中对应卡片，再点「下一步」。当前界面标记「自定义供应商（暂不支持）」。
2. **Web / Docker 版选「手动输入」**。即使显示 OAuth 标签，浏览器登录及内置登录窗口也仅桌面端支持。桌面端支持的平台可以按登录窗口提示完成授权。
3. 按表单帮助，从自己的供应商账户取得对应凭证。需要 API Token 时在平台的开发者或令牌管理页创建；需要网页登录态时先登录对应站点，按字段说明填写。不要把 Quota2API 分发给客户端的密钥填到这里。
4. 点「验证凭证」，处理报错后再点「添加账户」。返回列表确认供应商已启用、账户可用，再发一条短消息检查模型权限。

![添加供应商：搜索、选择内置平台，点击下一步](https://raw.githubusercontent.com/wiki/margrop/Quota2API/images/providers0.png)

### 示例：MiniMax

在「手动输入」填写 **JWT Token**。Real User ID 可先留空，系统尝试从 JWT 解析；验证失败时核对凭证有效期，必要时填同一账户的 Real User ID。验证成功后仍需提交「添加账户」。

![MiniMax 手动输入页面：必填凭证、验证和添加按钮](https://raw.githubusercontent.com/wiki/margrop/Quota2API/images/account.png)

## 内置平台凭证速查

下表用于辨别类型，具体字段、可选项以当前版本的添加窗口为准。登录令牌和会话 Cookie 可能会因退出登录或到期而失效。

| 平台 | 主要凭证 | 容易混淆的地方 |
| --- | --- | --- |
| DeepSeek | Token | 使用对应网页账户的令牌 |
| GLM | Refresh Token | 区别于短期 Access Token |
| Kimi | Token | 使用 Kimi 自己的登录凭证 |
| MiniMax | JWT Token | Real User ID 可选 |
| Mimo | Service Token、User ID、PH Token | 三项来自同一账户 |
| Perplexity | Session Token | 模型选择受账户权益限制 |
| Qwen | SSO Ticket | 国内版 |
| Qwen AI | Auth Token | 国际版，Cookies 可选 |
| Z.ai | Token | 和 GLM 分开配置 |
| ModelScope | API Token（SDK Token） | 可另填网页 Cookie 用于每日任务 |
| LongCat | API Key | 网页 Cookie 用于额度查询 |
| QuWork | 推理用 LLM Token | 签到另用账户 Access Token |
| WorkBuddy | Access Token | 可选 Refresh Token、API Domain |
| Trae | Cloud-IDE-JWT Token | 可选 Device ID |
| Qoder | PAT 或 Job Token | 按账户选择区域 |
| 豆包 | 会话 Cookie | 桌面设备 ID 可选 |

## 增加、替换和停用

- 已有供应商时，从该供应商卡片添加账户，逐个验证。需要在多个账户间分流，见 [负载均衡](https://github.com/margrop/Quota2API/wiki/Proxy)。
- 令牌失效时先在上游确认还能正常登录，再更新凭证并重新验证。若需替换账户，先测通新账户，再调整指向旧账户的映射，最后移除旧账户。
- 希望保留直接调用、仅退出自动选择时，关闭卡片里的「Auto 模型」。关闭整个供应商会影响该平台直接提供的模型。
- 多人使用时，只分发 [客户端 API Key](https://github.com/margrop/Quota2API/wiki/Keys)。上游登录凭证、Cookie 和控制台密码留给管理员。

---

[目录](https://github.com/margrop/Quota2API/wiki/Home) · [上一页：从打开管理页到第一条回复](https://github.com/margrop/Quota2API/wiki/Start) · [下一页：API Key 与权限](https://github.com/margrop/Quota2API/wiki/Keys)
