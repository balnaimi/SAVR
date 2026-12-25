/** Static helper runs after SAVR exits, replaces the AppImage, and relaunches it. */
export const INSTALL_HELPER = `#!/bin/sh
# SAVR update installer: called with <app-pid> <new-appimage> <installed-appimage>.
pid="$1"
new="$2"
target="$3"
shift 3

waited=0
while kill -0 "$pid" 2>/dev/null; do
  if [ "$waited" -ge 600 ]; then
    exit 1
  fi
  sleep 0.1
  waited=$((waited + 1))
done

sleep 0.5
backup="\${target}.savr-old"
rm -f "$backup" 2>/dev/null || true
if mv "$target" "$backup" 2>/dev/null; then
  if mv "$new" "$target" 2>/dev/null; then
    chmod +x "$target" 2>/dev/null || true
    rm -f "$backup" 2>/dev/null || true
    "$target" "$@" >/dev/null 2>&1 &
    exit 0
  fi
  mv "$backup" "$target" 2>/dev/null || true
fi
exit 1
`
