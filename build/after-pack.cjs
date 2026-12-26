const fs = require('node:fs');
const path = require('node:path');

/**
 * Linux only: puts a small launcher in front of the app.
 *
 * On Wayland an app may not choose where its windows go, so the HUD could not open on the chosen monitor. Running through
 * XWayland allows it, but Electron only takes that switch from the command line: set from main.ts it comes too late.
 */
const launcher = (bin) => `#!/bin/sh
here="$(dirname "$(readlink -f "$0")")"
case " $* " in
  *" --ozone-platform"*) ;;
  *) [ -n "$DISPLAY" ] && set -- --ozone-platform=x11 "$@" ;;
esac
exec "$here/${bin}" "$@"
`;

exports.default = async ({ electronPlatformName, appOutDir, packager }) => {
  if (electronPlatformName !== 'linux') return;
  const exe = path.join(appOutDir, packager.executableName);
  const bin = `${packager.executableName}-bin`;
  fs.renameSync(exe, path.join(appOutDir, bin));
  fs.writeFileSync(exe, launcher(bin), { mode: 0o755 });
};
