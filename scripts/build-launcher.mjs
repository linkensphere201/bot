import { copyFileSync, existsSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

copyFileSync('scripts/Start-Bot-Agent.cmd', 'dist/Start-Bot-Agent.cmd');
if (process.platform === 'win32') {
  const exe = join('dist', 'Start-Bot-Agent.exe');
  const source = join('scripts', 'Launcher.cs');
  const compiler = join(process.env.SystemRoot, 'Microsoft.NET', 'Framework', 'v4.0.30319', 'csc.exe');
  // An active Windows console locks its executable. Skip unchanged builds.
  if (
    !existsSync(exe) ||
    [source, import.meta.filename].some((f) => statSync(f).mtimeMs > statSync(exe).mtimeMs)
  ) {
    execFileSync(
      compiler,
      [
        '/nologo',
        '/target:exe',
        '/optimize+',
        '/codepage:65001',
        '/reference:System.Web.Extensions.dll',
        '/out:' + exe,
        source,
      ],
      { stdio: 'inherit' },
    );
  }
}
