#!/usr/bin/env bash
# Builds Pelea and installs it where Heroic can see it. Run it again after "git pull" to update.
set -euo pipefail
cd "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")"

NODE_VERSION=v24.24.0
NODE_SHA256=e18f625c59096773a08eabc889e41a9b44a265478ca3ad36441b66f8216dde17
# The Heroic Flatpak can only open certain folders; this is one of them.
TARGET="${PELEA_DIR:-$HOME/Games/Heroic/Pelea}"

say() { printf '\n\033[1;33m%s\033[0m\n' "$*"; }
fail() { printf '\n\033[1;31m%s\033[0m\n' "$*" >&2; exit 1; }

[[ "$(uname -s)-$(uname -m)" == Linux-x86_64 ]] || fail "This installer is for 64-bit Intel/AMD Linux."
[[ $EUID -ne 0 ]] || fail "Run this as your normal user, without sudo."
for tool in curl tar xz sha256sum; do command -v "$tool" >/dev/null || fail "Please install '$tool' first."; done
if [[ -e "$TARGET" && ! -x "$TARGET/pelea" ]]; then fail "$TARGET already exists and is not a Pelea install. Move it, or set PELEA_DIR."; fi

# Bazzite has no Node.js, so keep a private copy inside this folder. Nothing is installed system-wide.
node_ok() { command -v npm >/dev/null && node -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>22||(a===22&&b>=18)?0:1)' 2>/dev/null; }
if ! node_ok; then
  name="node-$NODE_VERSION-linux-x64"
  if [[ ! -x ".cache/$name/bin/node" ]]; then
    say "Downloading Node.js $NODE_VERSION (build tool, kept in this folder)"
    mkdir -p .cache
    curl -fL --retry 3 --progress-bar -o ".cache/$name.tar.xz" "https://nodejs.org/dist/$NODE_VERSION/$name.tar.xz"
    echo "$NODE_SHA256  .cache/$name.tar.xz" | sha256sum -c --quiet - || fail "The Node.js download is damaged. Please run this again."
    tar -xJf ".cache/$name.tar.xz" -C .cache
    rm ".cache/$name.tar.xz"
  fi
  export PATH="$PWD/.cache/$name/bin:$PATH"
fi

say "Downloading the game's parts"
npm ci --no-audit --no-fund
npx --no-install install-electron

say "Building Pelea"
npm run build

say "Installing to $TARGET"
mkdir -p "$TARGET"
rm -rf "$TARGET/app.new"
cp -r node_modules/electron/dist "$TARGET/app.new"
mkdir -p "$TARGET/app.new/resources/app"
rm -f "$TARGET/app.new/resources/default_app.asar"
cp desktop/main.js desktop/package.json desktop/icon.png "$TARGET/app.new/resources/app/"
cp -r dist "$TARGET/app.new/resources/app/dist"
# Swap in one step, so a failed build never breaks a working install. Saves live outside "app".
rm -rf "$TARGET/app"
mv "$TARGET/app.new" "$TARGET/app"
cp desktop/icon.png desktop/cover.png "$TARGET/"
install -m 755 desktop/pelea "$TARGET/pelea"

say "Done! Add it to Heroic:"
cat <<EOF
  1. Library > Add Game
  2. Title:        Pelea
     Platform:     Linux
     Executable:   $TARGET/pelea
     Image:        $TARGET/cover.png  (optional)
  3. Finish, then press Play.

To try it right now: "$TARGET/pelea"
EOF
