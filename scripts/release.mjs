import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

if (process.platform !== 'win32') throw Error('请在 Windows 上打包。');
const stamp = new Date().toISOString().replace(/[-:.]/g, '');
const name = 'bot-agent-win-' + stamp;
const root = resolve('release', name);
mkdirSync('release', { recursive: true });
mkdirSync(root);

// Copy only runtime files. Never sweep the project, dist or local node_modules.
function include(source, target = source) {
  const dest = join(root, target);
  mkdirSync(dirname(dest), { recursive: true });
  copyFileSync(source, dest);
}
for (const file of [
  'dist/bot-agent.exe',
  'dist/Start-Bot-Agent.cmd',
  'executor.example.json',
  'package-lock.json',
  'public/index.html',
  'public/app.js',
  'public/style.css',
  'scripts/launch-local.ps1',
  'scripts/start-local.ps1',
  'scripts/stop-local.ps1',
  'scripts/Configure-Feishu.cmd',
  'scripts/configure-feishu.ps1',
  'scripts/lan-cert.ps1',
  'scripts/backup.mjs',
  'docs/feishu.md',
  'README.md',
])
  include(file);

const files = execFileSync('git', ['ls-files', '-z', '--', 'src'], { encoding: 'utf8' });
for (const source of files.split('\0')) {
  if (!/\.(ts|mjs|js)$/.test(source) || source.endsWith('.d.ts')) continue;
  const runtime = source.replace(/\.ts$/, '.js');
  include(join('dist', runtime), runtime);
}
const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
pkg.scripts = {
  start: pkg.scripts.start,
  backup: pkg.scripts.backup,
  'feishu:configure': pkg.scripts['feishu:configure'],
};
writeFileSync(join(root, 'package.json'), JSON.stringify(pkg, null, 2));
function run(command, args) {
  execFileSync(command, args, { cwd: root, stdio: 'inherit' });
}
run(process.execPath, [
  process.env.npm_execpath,
  'ci',
  '--omit=dev',
  '--ignore-scripts',
  '--no-audit',
  '--no-fund',
  '--prefer-offline',
]);
// Verify imports without opening ports, contacting Feishu or creating a Codex conversation.
run(process.execPath, [
  '--input-type=module',
  '-e',
  `
  import './src/assistant.mjs';
  import './src/channels/feishu/index.mjs';
  import './src/api.js';
  import { executorDefaults } from './src/executor.js';
  executorDefaults('.');
`,
]);
const zip = name + '.zip';
execFileSync('tar.exe', ['-a', '-cf', zip, name], { cwd: 'release', stdio: 'inherit' });
const file = resolve('release', zip);
const digest = createHash('sha256').update(readFileSync(file)).digest('hex');
writeFileSync(file + '.sha256', digest + '  ' + zip + '\n');
console.log(file, digest);
