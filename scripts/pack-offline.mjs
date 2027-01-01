#!/usr/bin/env node
/**
 * pack-offline.mjs — 一键构建可离线安装的 pnpm 包（.tgz）
 *
 * 默认目标：@steam/steamkit（零运行时依赖，单 tgz 即可离线安装）。
 *
 * 用法：
 *   node scripts/pack-offline.mjs [选项]
 *
 * 选项：
 *   --filter <pkg[,pkg]>   要打包的 workspace 包（可重复/逗号分隔），默认 @steam/steamkit
 *   --closure              打包目标包的 workspace 依赖闭包（拓扑序）
 *   --out <dir>            产物目录，默认 release/offline
 *   --no-build             打包前不执行 tsc 构建
 *   --verify               打包后做一次"空 store + --offline"真实安装自测
 *   --keep-temp            --verify 自测的临时目录保留（便于排查）
 *   --help                 显示帮助
 *
 * 产物：
 *   <out>/<tarball>.tgz      每个包一个 tarball
 *   <out>/manifest.json      包名/版本/大小/sha512/依赖/导出校验结果
 *   <out>/OFFLINE.md         离线安装说明（自动生成）
 */

import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PNPM = process.env.PNPM_BIN || 'pnpm';

// ─── 参数解析 ────────────────────────────────────────────
function parseArgs(argv) {
  const opts = {
    filters: [],
    closure: false,
    out: 'release/offline',
    build: true,
    verify: false,
    keepTemp: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') {
      opts.help = true;
    } else if (a === '--filter') {
      opts.filters.push(...String(argv[++i] ?? '').split(',').map((s) => s.trim()).filter(Boolean));
    } else if (a.startsWith('--filter=')) {
      opts.filters.push(...a.slice(9).split(',').map((s) => s.trim()).filter(Boolean));
    } else if (a === '--closure') {
      opts.closure = true;
    } else if (a === '--out') {
      opts.out = argv[++i];
    } else if (a.startsWith('--out=')) {
      opts.out = a.slice(6);
    } else if (a === '--no-build') {
      opts.build = false;
    } else if (a === '--verify') {
      opts.verify = true;
    } else if (a === '--keep-temp') {
      opts.keepTemp = true;
    } else {
      throw new Error(`未知参数: ${a}（使用 --help 查看用法）`);
    }
  }
  if (opts.filters.length === 0) opts.filters.push('@steam/steamkit');
  return opts;
}

// ─── 子进程工具 ──────────────────────────────────────────
function run(cmd, args, { cwd = ROOT, capture = true, allowFail = false } = {}) {
  const res = spawnSync(cmd, args, {
    cwd,
    encoding: 'utf8',
    stdio: capture ? ['ignore', 'pipe', 'pipe'] : 'inherit',
    shell: process.platform === 'win32',
    env: { ...process.env, COREPACK_ENABLE_DOWNLOAD_PROMPT: '0' },
  });
  if (res.error && res.error.code === 'ENOENT' && cmd === PNPM) {
    // 回退到 corepack pnpm
    return run('corepack', [PNPM, ...args], { cwd, capture, allowFail });
  }
  if (res.status !== 0 && !allowFail) {
    const detail = [res.stdout, res.stderr].filter(Boolean).join('\n').trim();
    throw new Error(`命令失败 (${res.status}): ${cmd} ${args.join(' ')}\n${detail}`);
  }
  return res;
}

function pnpm(args, opts) {
  return run(PNPM, args, opts);
}

// ─── workspace 包发现 ────────────────────────────────────
function readWorkspacePackages() {
  const map = new Map();
  for (const base of ['packages', 'apps']) {
    const dir = path.join(ROOT, base);
    if (!fs.existsSync(dir)) continue;
    for (const entry of fs.readdirSync(dir)) {
      const pkgJson = path.join(dir, entry, 'package.json');
      if (!fs.existsSync(pkgJson)) continue;
      const json = JSON.parse(fs.readFileSync(pkgJson, 'utf8'));
      map.set(json.name, {
        name: json.name,
        version: json.version,
        private: Boolean(json.private),
        dir: path.join(dir, entry),
        json,
        workspaceDeps: Object.entries(json.dependencies ?? {})
          .filter(([, v]) => String(v).startsWith('workspace:'))
          .map(([k]) => k),
      });
    }
  }
  return map;
}

/** 收集依赖闭包并做拓扑排序（被依赖者在前） */
function resolveTargets(filters, closure, packages) {
  const selected = new Set();
  const visit = (name, chain = []) => {
    if (!packages.has(name)) throw new Error(`找不到 workspace 包: ${name}`);
    if (selected.has(name)) return;
    if (chain.includes(name)) throw new Error(`检测到循环依赖: ${[...chain, name].join(' -> ')}`);
    const pkg = packages.get(name);
    if (pkg.private) throw new Error(`拒绝打包私有包: ${name}`);
    if (closure) {
      for (const dep of pkg.workspaceDeps) visit(dep, [...chain, name]);
    }
    selected.add(name);
  };
  for (const f of filters) visit(f);
  // 插入顺序天然满足拓扑序（先递归依赖再加入自己）
  return [...selected].map((n) => packages.get(n));
}

// ─── tarball 检查 ────────────────────────────────────────
function listTar(tgz) {
  const res = run('tar', ['-tzf', tgz]);
  return res.stdout.split('\n').map((s) => s.trim()).filter(Boolean);
}

function readTarFile(tgz, file) {
  const res = run('tar', ['-xOzf', tgz, file]);
  return res.stdout;
}

function checkExports(pkgJson, entries) {
  const entrySet = new Set(entries);
  const targets = new Set();
  const collect = (v) => {
    if (typeof v === 'string') targets.add(v.replace(/^\.\//, ''));
    else if (v && typeof v === 'object') Object.values(v).forEach(collect);
  };
  collect(pkgJson.main);
  collect(pkgJson.types);
  if (pkgJson.exports) collect(pkgJson.exports);
  const missing = [...targets].filter((t) => !entrySet.has(`package/${t}`));
  return { checked: targets.size, missing };
}

// ─── 打包单个包 ──────────────────────────────────────────
function packOne(pkg, outDir, { build }) {
  if (build) {
    log(`  · 构建 ${pkg.name}`);
    const r = pnpm(['run', 'build'], { cwd: pkg.dir, allowFail: true });
    if (r.status !== 0) {
      const detail = [r.stdout, r.stderr].filter(Boolean).join('\n').trim();
      throw new Error(`构建失败: ${pkg.name}\n${detail}`);
    }
  }
  log(`  · 打包 ${pkg.name}@${pkg.version}`);
  // 在包目录内执行 pack，避免不同 pnpm 版本对 `--filter pack` 的支持差异
  const res = pnpm(['pack', '--pack-destination', outDir], { cwd: pkg.dir });
  const lines = `${res.stdout}\n${res.stderr}`.split('\n').map((s) => s.trim()).filter(Boolean);
  let tgzPath = lines.filter((l) => l.endsWith('.tgz')).pop();
  if (!tgzPath) {
    const base = `${pkg.name.replace(/^@/, '').replace('/', '-')}-${pkg.version}.tgz`;
    const candidate = path.join(outDir, base);
    if (!fs.existsSync(candidate)) throw new Error(`无法定位 tarball: ${pkg.name}`);
    tgzPath = candidate;
  }
  if (!fs.existsSync(tgzPath)) tgzPath = path.join(outDir, path.basename(tgzPath));

  const entries = listTar(tgzPath);
  const packedJson = JSON.parse(readTarFile(tgzPath, 'package/package.json'));
  const buf = fs.readFileSync(tgzPath);
  return {
    name: packedJson.name,
    version: packedJson.version,
    file: path.basename(tgzPath),
    sizeBytes: buf.length,
    sha512: crypto.createHash('sha512').update(buf).digest('base64'),
    dependencies: packedJson.dependencies ?? {},
    peerDependencies: packedJson.peerDependencies ?? {},
    exportsCheck: checkExports(packedJson, entries),
    fileCount: entries.length,
    _tgzPath: tgzPath,
    _packedJson: packedJson,
  };
}

// ─── 离线安装自测 ────────────────────────────────────────
function verifyOfflineInstall(packed, primaryName, { keepTemp }) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sgh-offline-verify-'));
  const store = path.join(tmp, 'store');
  const app = path.join(tmp, 'app');
  fs.mkdirSync(app, { recursive: true });
  const overrides = Object.fromEntries(
    packed.map((p) => [p.name, `file:${p._tgzPath}`]),
  );
  fs.writeFileSync(
    path.join(app, 'package.json'),
    JSON.stringify(
      { name: 'offline-verify', private: true, type: 'module', pnpm: { overrides } },
      null,
      2,
    ),
  );
  try {
    log('  · 自测：空 store + --offline 安装 tarball');
    const addArgs = [
      'add',
      ...packed.map((p) => p._tgzPath),
      '--offline',
      '--store-dir',
      store,
    ];
    pnpm(addArgs, { cwd: app });
    log(`  · 自测：node 导入 ${primaryName} 及其子路径`);
    const primaryPacked = packed.find((p) => p.name === primaryName) ?? packed[0];
    const subpaths = Object.keys(primaryPacked._packedJson.exports ?? {})
      .filter((k) => k !== '.' && !/react|components/.test(k));
    const code = `
      const root = await import(${JSON.stringify(primaryName)});
      const names = ${JSON.stringify(subpaths)};
      let total = Object.keys(root).length;
      for (const sp of names) {
        const mod = await import(${JSON.stringify(primaryName)} + sp.slice(1));
        total += Object.keys(mod).length;
      }
      console.log(JSON.stringify({ root: Object.keys(root).length, subpaths: names.length, total }));
    `;
    const nodeRes = run(process.execPath, ['--input-type=module', '-e', code], { cwd: app });
    const info = JSON.parse(nodeRes.stdout.trim().split('\n').pop());
    log(`  · 自测通过：root 导出 ${info.root} 项，子路径 ${info.subpaths} 个可加载`);
    return { ok: true, ...info };
  } catch (err) {
    log(`  ✗ 离线自测失败：${err.message}`);
    return { ok: false, error: err.message };
  } finally {
    if (keepTemp) log(`  · 临时目录保留：${tmp}`);
    else fs.rmSync(tmp, { recursive: true, force: true });
  }
}

// ─── OFFLINE.md 生成 ─────────────────────────────────────
function writeOfflineDoc(outDir, packed, manifestFile) {
  const rows = packed
    .map((p) => `| \`${p.name}\` | ${p.version} | \`${p.file}\` | ${(p.sizeBytes / 1024).toFixed(1)} KB | \`sha512-${p.sha512.slice(0, 16)}…\` |`)
    .join('\n');
  const installCmds = packed.map((p) => `pnpm add ./${p.file}`).join('\n# 或逐个安装\n');
  const doc = `# 离线安装包（pnpm tarball）

> 由 \`node scripts/pack-offline.mjs\` 自动生成，请勿手工编辑。包清单与校验和见 \`${manifestFile}\`。

## 产物清单

| 包 | 版本 | 文件 | 大小 | sha512 |
| --- | --- | --- | --- | --- |
${rows}

## 安装方式一：tarball 直接安装（推荐，无需 registry）

\`\`\`bash
${installCmds}
\`\`\`

npm 同样可用：\`npm install ./${packed[0].file}\`。

## 安装方式二：离线项目整体迁移

\`\`\`bash
# 提前在联网机器准备 pnpm store（按锁文件下载全部依赖）
pnpm fetch --frozen-lockfile --store-dir ./pnpm-store

# 拷贝项目 + pnpm-store 到离线机器后
pnpm install --offline --frozen-lockfile --store-dir ./pnpm-store
\`\`\`

## 校验

\`\`\`bash
shasum -a 512 ./${packed[0].file}
\`\`\`
与 \`${manifestFile}\` 中的 \`sha512\` 比对。

## 说明

- tarball 内 \`package.json\` 的 \`workspace:*\` 已被 pnpm 改写为真实版本号。
- 若目标包仍有未打包的 \`@steam/*\` 依赖，请使用 \`--closure\` 重新打包闭包，并在离线项目中使用 \`pnpm.overrides\` 指向对应 tarball。
- 如含可选 peer 依赖（如 \`react\`），未安装时不会影响根入口导入；相关子路径仅在安装 peer 后可用。
`;
  fs.writeFileSync(path.join(outDir, 'OFFLINE.md'), doc);
}

// ─── 日志 ────────────────────────────────────────────────
const t0 = Date.now();
function log(msg) {
  console.log(`[pack-offline] ${msg}`);
}

// ─── 主流程 ──────────────────────────────────────────────
function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    log('用法: node scripts/pack-offline.mjs [--filter pkg[,pkg]] [--closure] [--out dir] [--no-build] [--verify] [--keep-temp]');
    return;
  }
  const outDir = path.resolve(ROOT, opts.out);
  fs.mkdirSync(outDir, { recursive: true });

  const packages = readWorkspacePackages();
  const targets = resolveTargets(opts.filters, opts.closure, packages);
  log(`目标包（${targets.length}）: ${targets.map((p) => `${p.name}@${p.version}`).join(', ')}`);
  log(`产物目录: ${path.relative(ROOT, outDir) || outDir}`);

  const packed = [];
  for (const pkg of targets) {
    packed.push(packOne(pkg, outDir, { build: opts.build }));
  }

  // 校验
  let failed = false;
  for (const p of packed) {
    const internalDeps = Object.keys(p.dependencies).filter((d) => d.startsWith('@steam/'));
    const missingInternal = internalDeps.filter((d) => !packed.some((x) => x.name === d));
    const workspaceLeak = JSON.stringify(p._packedJson).includes('workspace:');
    const expOk = p.exportsCheck.missing.length === 0;
    if (workspaceLeak || !expOk || (missingInternal.length > 0 && !opts.closure)) {
      failed = true;
    }
    log(
      [
        `校验 ${p.name}:`,
        `exports ${p.exportsCheck.checked} 项${expOk ? '全部存在' : `，缺失 ${p.exportsCheck.missing.join(', ')}`}`,
        `workspace: 残留 ${workspaceLeak ? '有 ✗' : '无 ✓'}`,
        internalDeps.length
          ? `内部依赖 ${internalDeps.join(', ')}${missingInternal.length ? `（未随包 ${missingInternal.join(', ')}，建议 --closure）` : '（已同批打包 ✓）'}`
          : '零内部依赖 ✓',
      ].join(' '),
    );
  }

  let verifyResult = null;
  if (opts.verify) {
    verifyResult = verifyOfflineInstall(packed, targets[targets.length - 1].name, opts);
    if (!verifyResult.ok) failed = true;
  }

  const manifest = {
    generatedAt: new Date().toISOString(),
    generatedBy: 'scripts/pack-offline.mjs',
    node: process.version,
    pnpm: pnpm(['-v']).stdout.trim(),
    packages: packed.map((p) => Object.fromEntries(Object.entries(p).filter(([k]) => !k.startsWith('_')))),
    verify: verifyResult,
  };
  const manifestFile = 'manifest.json';
  fs.writeFileSync(path.join(outDir, manifestFile), JSON.stringify(manifest, null, 2) + '\n');
  writeOfflineDoc(outDir, packed, manifestFile);

  log('');
  for (const p of packed) {
    log(`产 物: ${path.relative(ROOT, p._tgzPath)}  (${(p.sizeBytes / 1024).toFixed(1)} KB, ${p.fileCount} 个文件)`);
  }
  log(`清 单: ${path.relative(ROOT, path.join(outDir, manifestFile))} / OFFLINE.md`);
  log(`耗时: ${((Date.now() - t0) / 1000).toFixed(1)}s`);

  if (failed) {
    console.error('[pack-offline] 存在未通过的校验项，请查看以上输出');
    process.exitCode = 1;
  }
}

main();
