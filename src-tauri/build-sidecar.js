// wigwag-mcp-spec.md section 14: the sidecar ships inside the app bundle
// via Tauri's `bundle.externalBin` convention, which (confirmed by
// reading tauri-build 2.7.2's own build.rs logic, src/lib.rs around
// `copy_binaries`) requires the binary to already exist at
// `binaries/<name>-<host-triple>` *before* `cargo build`/`cargo check`
// of the main src-tauri package runs at all -- it's not optional, a
// missing file is a hard build error, for `tauri dev` as much as
// `tauri build`. So this has to run as part of beforeDevCommand/
// beforeBuildCommand (ahead of cargo), not as a cargo build step of its
// own.
//
// Builds the real `wigwag-mcp` sidecar crate (a workspace member, not a
// dependency of the main package -- it's a separate process, not linked
// in) in release mode, then copies it into src-tauri/binaries/ with the
// host triple suffix Tauri's own convention expects. Uses the HOST
// triple from `rustc -vV`, not a cross-compile `--target` -- this
// matches how this project's own release CI actually builds (one job
// per OS, each native, via tauri-apps/tauri-action), so there's no
// cross-compiled triple to resolve here; a future cross-compiling build
// would need this script to also honor a `--target` passed through.
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const srcTauriDir = path.join(__dirname);
const exeSuffix = process.platform === 'win32' ? '.exe' : '';

function hostTriple() {
  const out = execFileSync('rustc', ['-vV'], { encoding: 'utf8' });
  const line = out.split('\n').find(l => l.startsWith('host: '));
  if (!line) throw new Error('could not determine host triple from `rustc -vV`');
  return line.slice('host: '.length).trim();
}

execFileSync('cargo', ['build', '--release', '--package', 'wigwag-mcp'], {
  cwd: srcTauriDir,
  stdio: 'inherit'
});

const triple = hostTriple();
const builtPath = path.join(srcTauriDir, 'target', 'release', 'wigwag-mcp' + exeSuffix);
const binariesDir = path.join(srcTauriDir, 'binaries');
const destPath = path.join(binariesDir, `wigwag-mcp-${triple}${exeSuffix}`);

fs.mkdirSync(binariesDir, { recursive: true });
fs.copyFileSync(builtPath, destPath);
if (exeSuffix === '') fs.chmodSync(destPath, 0o755);
console.log(`built wigwag-mcp -> src-tauri/binaries/wigwag-mcp-${triple}${exeSuffix}`);
