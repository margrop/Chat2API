# Package Manager Distribution Setup Guide

本指南说明如何一次性完成 **Homebrew (macOS)**、**Winget / Scoop (Windows)** 和 **APT (Debian / Ubuntu)** 的初始化配置。完成一次后，每次在 GitHub 上发布正式 Release（非 prerelease），`.github/workflows/publish-pkg-managers.yml` 会自动同步更新所有渠道。

---

## 1. 创建目标仓库（一次性）

在你的 GitHub 账号 `margrop` 下创建以下 **Public** 仓库（勾选 *Add a README file*，确保有默认分支 `main`）：

| 仓库名 | 用途 | 额外设置 |
| :--- | :--- | :--- |
| `margrop/homebrew-tap` | macOS Homebrew Cask 源 | 无 |
| `margrop/scoop-bucket` | Windows Scoop Bucket 源 | 无 |
| `margrop/apt-repo` | Debian / Ubuntu APT 源 | **Settings → Pages → Deploy from a branch → `main` / `(root)`** |

---

## 2. 生成 APT 签名 GPG 密钥（一次性）

在本地终端执行：

```bash
# 1. 生成专用发包密钥（按提示选择 RSA 4096 或 ECC，设置邮箱与密码）
gpg --full-generate-key

# 2. 查看密钥指纹（记下 <KEY_ID>）
gpg --list-secret-keys --keyid-format=long

# 3. 导出 ASCII 格式私钥（复制到剪贴板，用于 GitHub Secret GPG_PRIVATE_KEY）
gpg --armor --export-secret-keys <KEY_ID>
```

---

## 3. 配置 GitHub Secrets（一次性）

进入 `margrop/Quota2API` → **Settings → Secrets and variables → Actions → New repository secret**：

| Secret 名称 | 必填 | 说明 |
| :--- | :--- | :--- |
| `PKG_MANAGERS_TOKEN` | 推荐 | 一个拥有 `repo` 权限的 Personal Access Token（Classic PAT 即可同时覆盖 `homebrew-tap`、`scoop-bucket`、`apt-repo` 和向 `microsoft/winget-pkgs` 提 PR）。如需拆分，也可分别配置 `HOMEBREW_TAP_TOKEN`、`SCOOP_BUCKET_TOKEN`、`WINGET_GITHUB_TOKEN`、`APT_REPO_TOKEN`。 |
| `GPG_PRIVATE_KEY` | APT 必填 | 上一步导出的 ASCII 格式 GPG 私钥全文（包含 `-----BEGIN PGP PRIVATE KEY BLOCK-----` 到 `-----END PGP PRIVATE KEY BLOCK-----`）。 |
| `GPG_PASSPHRASE` | 若设了密码 | 上一步生成 GPG 密钥时设置的密码（无密码可留空）。 |

> **说明**：未配置某个渠道的 Secret 时，对应 Job 会打印 warning 并自动跳过，不会影响其他渠道。

---

## 4. Winget 首次收录（仅首次需要）

`winget-releaser` 只能更新已在 `microsoft/winget-pkgs` 中存在的包，因此第一个正式版本需要手动提交一次初始 PR（任选其一）：

- **方式 A（推荐，使用本仓库自动生成的 Manifest）**：
  1. 手动触发一次 `Publish Package Managers` workflow（或发布正式版），在 `Winget (Windows)` job 中下载 `winget-manifests-<version>` artifact；
  2. Fork [microsoft/winget-pkgs](https://github.com/microsoft/winget-pkgs)，把 4 个 `.yaml` 文件放到：
     `manifests/m/margrop/Quota2API/<version>/`
  3. 提 PR 合并后，后续版本由 workflow 全自动更新。

- **方式 B（在 Windows 上用官方工具）**：
  ```powershell
  winget install Microsoft.WingetCreate
  wingetcreate new https://github.com/margrop/Quota2API/releases/download/v<version>/Quota2API-<version>-x64-setup.exe
  ```
  PackageIdentifier 填写 `margrop.Quota2API`，InstallerType 选择 `nullsoft`。

---

## 5. 触发发布与本地测试

- **自动触发**：在 GitHub Releases 将 Draft 发布为正式 Release（不勾选 *Set as a pre-release*）时自动运行。
- **手动触发**：进入 GitHub Actions → **Publish Package Managers** → **Run workflow**，输入已有 Release 的 tag（如 `v1.7.0`）并勾选需要同步的渠道。
- **本地预览生成结果**：
  ```bash
  node scripts/package/pkg-managers.mjs homebrew --version 1.7.0 --sha256-arm64 <sha> --sha256-x64 <sha> --out /tmp/quota2api.rb
  node scripts/package/pkg-managers.mjs scoop --version 1.7.0 --sha256-x64 <sha> --out /tmp/quota2api.json
  node scripts/package/pkg-managers.mjs winget --version 1.7.0 --sha256-x64 <sha> --out-dir /tmp/winget
  ```
