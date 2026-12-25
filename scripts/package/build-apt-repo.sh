#!/usr/bin/env bash
# Build and GPG-sign a static APT repository directory (suitable for GitHub Pages).
#
# Usage:
#   scripts/package/build-apt-repo.sh \
#     --repo-dir <path-to-apt-repo> \
#     --deb-dir <path-containing-deb-files> \
#     [--gpg-key-id <fingerprint-or-email>] \
#     [--pages-url <https://margrop.github.io/apt-repo>]
#
# Environment variables (optional, used in CI):
#   GPG_PASSPHRASE  Passphrase for the imported GPG signing key.

set -euo pipefail

REPO_DIR=""
DEB_DIR=""
GPG_KEY_ID=""
PAGES_URL="https://blog.margrop.net/apt-repo"
SUITE="stable"
COMPONENT="main"
ORIGIN="Quota2API"
LABEL="Quota2API APT Repository"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --repo-dir)
      REPO_DIR="$2"
      shift 2
      ;;
    --deb-dir)
      DEB_DIR="$2"
      shift 2
      ;;
    --gpg-key-id)
      GPG_KEY_ID="$2"
      shift 2
      ;;
    --pages-url)
      PAGES_URL="$2"
      shift 2
      ;;
    *)
      echo "Unknown argument: $1" >&2
      exit 1
      ;;
  esac
done

if [[ -z "$REPO_DIR" || -z "$DEB_DIR" ]]; then
  echo "Usage: $0 --repo-dir <dir> --deb-dir <dir> [--gpg-key-id <id>] [--pages-url <url>]" >&2
  exit 1
fi

for cmd in dpkg-scanpackages apt-ftparchive dpkg-deb gzip gpg; do
  if ! command -v "$cmd" >/dev/null 2>&1; then
    echo "Missing required command: $cmd (install dpkg-dev, apt-utils, gnupg)" >&2
    exit 1
  fi
done

mkdir -p "$REPO_DIR/pool/$COMPONENT"

shopt -s nullglob
debs=("$DEB_DIR"/*.deb)
if [[ ${#debs[@]} -eq 0 ]]; then
  echo "No .deb files found in $DEB_DIR" >&2
  exit 1
fi

for deb in "${debs[@]}"; do
  arch="$(dpkg-deb -f "$deb" Architecture)"
  pkg="$(dpkg-deb -f "$deb" Package)"
  ver="$(dpkg-deb -f "$deb" Version)"
  dest_dir="$REPO_DIR/pool/$COMPONENT/$arch"
  mkdir -p "$dest_dir"
  dest_file="$dest_dir/${pkg}_${ver}_${arch}.deb"
  cp -f "$deb" "$dest_file"
  echo "Added $dest_file"
done

pushd "$REPO_DIR" >/dev/null

# Discover all architectures currently present in pool/main
ARCHES=()
for arch_dir in "pool/$COMPONENT"/*; do
  [[ -d "$arch_dir" ]] || continue
  arch="$(basename "$arch_dir")"
  if compgen -G "$arch_dir/*.deb" >/dev/null; then
    ARCHES+=("$arch")
  fi
done

if [[ ${#ARCHES[@]} -eq 0 ]]; then
  echo "No .deb packages present in pool/$COMPONENT" >&2
  exit 1
fi

ARCH_LIST="${ARCHES[*]}"
echo "Generating APT metadata for architectures: $ARCH_LIST"

for arch in "${ARCHES[@]}"; do
  bin_dir="dists/$SUITE/$COMPONENT/binary-$arch"
  mkdir -p "$bin_dir"
  dpkg-scanpackages --multiversion --arch "$arch" "pool/$COMPONENT/$arch" > "$bin_dir/Packages"
  gzip -9c "$bin_dir/Packages" > "$bin_dir/Packages.gz"
done

apt-ftparchive \
  -o "APT::FTPArchive::Release::Origin=$ORIGIN" \
  -o "APT::FTPArchive::Release::Label=$LABEL" \
  -o "APT::FTPArchive::Release::Suite=$SUITE" \
  -o "APT::FTPArchive::Release::Codename=$SUITE" \
  -o "APT::FTPArchive::Release::Architectures=$ARCH_LIST" \
  -o "APT::FTPArchive::Release::Components=$COMPONENT" \
  -o "APT::FTPArchive::Release::Description=Official APT repository for Quota2API" \
  release "dists/$SUITE" > "dists/$SUITE/Release"

GPG_ARGS=(--batch --yes --digest-algo SHA256)
if [[ -n "$GPG_KEY_ID" ]]; then
  GPG_ARGS+=(--default-key "$GPG_KEY_ID")
fi
if [[ -n "${GPG_PASSPHRASE:-}" ]]; then
  GPG_ARGS+=(--pinentry-mode loopback --passphrase "$GPG_PASSPHRASE")
fi

gpg "${GPG_ARGS[@]}" -abs -o "dists/$SUITE/Release.gpg" "dists/$SUITE/Release"
gpg "${GPG_ARGS[@]}" --clearsign -o "dists/$SUITE/InRelease" "dists/$SUITE/Release"

if [[ -n "$GPG_KEY_ID" ]]; then
  gpg --armor --export "$GPG_KEY_ID" > KEY.gpg
else
  gpg --armor --export > KEY.gpg
fi

touch .nojekyll

cat > index.html <<EOF
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Quota2API APT Repository</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; max-width: 760px; margin: 3rem auto; padding: 0 1.25rem; line-height: 1.6; color: #1f2937; }
    pre { background: #111827; color: #f9fafb; padding: 1rem; border-radius: 8px; overflow-x: auto; }
    code { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; }
  </style>
</head>
<body>
  <h1>Quota2API APT Repository</h1>
  <p>Install Quota2API on Debian / Ubuntu (<code>${ARCH_LIST}</code>):</p>
  <pre><code>curl -fsSL ${PAGES_URL}/KEY.gpg | sudo gpg --dearmor -o /usr/share/keyrings/quota2api.gpg
echo "deb [signed-by=/usr/share/keyrings/quota2api.gpg] ${PAGES_URL} ${SUITE} ${COMPONENT}" | sudo tee /etc/apt/sources.list.d/quota2api.list
sudo apt update
sudo apt install quota2api</code></pre>
  <p>Project home: <a href="https://github.com/margrop/Quota2API">github.com/margrop/Quota2API</a></p>
</body>
</html>
EOF

popd >/dev/null
echo "APT repository built successfully in $REPO_DIR"
