#!/usr/bin/env node
/**
 * Checks compatibility between the project's `vite` version and all Vite plugins
 * (including `@tailwindcss/vite`, `@vitejs/plugin-react`, and `tailwindcss`).
 *
 * Exit code 0 = all compatible.
 * Exit code 1 = conflict or missing package detected.
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const rootDir = process.cwd();
const rootPkgPath = path.join(rootDir, 'package.json');

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function parseSemver(raw) {
  const cleaned = String(raw || '').trim().replace(/^v/, '');
  const match = cleaned.match(/^(\d+)(?:\.(\d+))?(?:\.(\d+))?/);
  if (!match) return null;
  return {
    major: Number(match[1]),
    minor: Number(match[2] ?? 0),
    patch: Number(match[3] ?? 0),
  };
}

function compareSemver(a, b) {
  if (a.major !== b.major) return a.major - b.major;
  if (a.minor !== b.minor) return a.minor - b.minor;
  return a.patch - b.patch;
}

function satisfiesComparator(version, token) {
  const t = token.trim();
  if (!t || t === '*' || t === 'latest') return true;

  if (t.startsWith('^')) {
    const base = parseSemver(t.slice(1));
    if (!base) return false;
    if (compareSemver(version, base) < 0) return false;
    if (base.major > 0) return version.major === base.major;
    if (base.minor > 0) return version.major === 0 && version.minor === base.minor;
    return version.major === 0 && version.minor === 0 && version.patch === base.patch;
  }

  if (t.startsWith('~')) {
    const base = parseSemver(t.slice(1));
    if (!base) return false;
    if (compareSemver(version, base) < 0) return false;
    return version.major === base.major && version.minor === base.minor;
  }

  if (t.startsWith('>=')) {
    const base = parseSemver(t.slice(2));
    return Boolean(base) && compareSemver(version, base) >= 0;
  }

  if (t.startsWith('<=')) {
    const base = parseSemver(t.slice(2));
    return Boolean(base) && compareSemver(version, base) <= 0;
  }

  if (t.startsWith('>')) {
    const base = parseSemver(t.slice(1));
    return Boolean(base) && compareSemver(version, base) > 0;
  }

  if (t.startsWith('<')) {
    const base = parseSemver(t.slice(1));
    return Boolean(base) && compareSemver(version, base) < 0;
  }

  const exact = parseSemver(t);
  if (!exact) return false;
  const parts = t.split('.');
  if (parts.length === 1) return version.major === exact.major;
  if (parts.length === 2) return version.major === exact.major && version.minor === exact.minor;
  return compareSemver(version, exact) === 0;
}

export function satisfiesRange(versionStr, rangeStr) {
  const version = parseSemver(versionStr);
  if (!version) return false;
  const branches = String(rangeStr || '*').split('||');
  return branches.some((branch) => {
    const tokens = branch
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    if (tokens.length === 0) return true;
    return tokens.every((tok) => satisfiesComparator(version, tok));
  });
}

function getInstalledPkg(pkgName) {
  const pkgPath = path.join(rootDir, 'node_modules', ...pkgName.split('/'), 'package.json');
  if (!fs.existsSync(pkgPath)) return null;
  return readJson(pkgPath);
}

export function runViteDependencyCheck() {
  const rootPkg = readJson(rootPkgPath);
  const allDeclared = {
    ...(rootPkg.dependencies || {}),
    ...(rootPkg.devDependencies || {}),
  };

  const issues = [];
  const report = [];

  const viteDeclared = allDeclared.vite;
  const viteInstalled = getInstalledPkg('vite');
  if (!viteDeclared) {
    issues.push('`vite` is not declared in package.json.');
  }
  if (!viteInstalled) {
    issues.push('`vite` is not installed in node_modules. Run `npm install`.');
  }

  const viteVersion = viteInstalled?.version || parseSemver(viteDeclared)?.major + '.0.0';
  if (viteDeclared && viteInstalled && !satisfiesRange(viteInstalled.version, viteDeclared)) {
    issues.push(
      `Installed vite@${viteInstalled.version} does not satisfy package.json range "${viteDeclared}".`
    );
  }

  const requiredPlugins = ['@tailwindcss/vite', '@vitejs/plugin-react'];
  const candidateNames = new Set([
    ...requiredPlugins,
    ...Object.keys(allDeclared).filter(
      (name) => name !== 'vite' && (name.includes('vite') || name.includes('tailwind'))
    ),
  ]);

  for (const pkgName of candidateNames) {
    const declaredRange = allDeclared[pkgName];
    const installed = getInstalledPkg(pkgName);

    if (!declaredRange) {
      if (requiredPlugins.includes(pkgName)) {
        issues.push(`Required Vite plugin \`${pkgName}\` is missing from package.json.`);
      }
      continue;
    }

    if (!installed) {
      issues.push(`\`${pkgName}\` (${declaredRange}) is not installed in node_modules.`);
      continue;
    }

    const declaredOk = satisfiesRange(installed.version, declaredRange);
    if (!declaredOk) {
      issues.push(
        `Installed ${pkgName}@${installed.version} does not satisfy package.json range "${declaredRange}".`
      );
    }

    const vitePeer = installed.peerDependencies?.vite;
    let peerOk = true;
    if (vitePeer && viteInstalled?.version) {
      peerOk = satisfiesRange(viteInstalled.version, vitePeer);
      if (!peerOk) {
        issues.push(
          `Conflict: ${pkgName}@${installed.version} requires peer vite "${vitePeer}", but installed vite is ${viteInstalled.version}.`
        );
      }
    }

    report.push({
      package: pkgName,
      declared: declaredRange,
      installed: installed.version,
      vitePeer: vitePeer || 'n/a',
      status: declaredOk && peerOk ? 'OK' : 'CONFLICT',
    });
  }

  // Ensure tailwindcss and @tailwindcss/vite share the same major.minor line
  const twCore = getInstalledPkg('tailwindcss');
  const twVite = getInstalledPkg('@tailwindcss/vite');
  if (twCore && twVite) {
    const coreSem = parseSemver(twCore.version);
    const viteSem = parseSemver(twVite.version);
    if (coreSem && viteSem && (coreSem.major !== viteSem.major || coreSem.minor !== viteSem.minor)) {
      issues.push(
        `Version mismatch: tailwindcss@${twCore.version} vs @tailwindcss/vite@${twVite.version}. Keep major.minor aligned.`
      );
    }
  }

  return {
    ok: issues.length === 0,
    viteDeclared,
    viteInstalled: viteInstalled?.version || null,
    report,
    issues,
  };
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);

if (isDirectRun) {
  const result = runViteDependencyCheck();
  console.log(
    `[check-vite-deps] vite declared="${result.viteDeclared || 'missing'}" installed="${result.viteInstalled || 'missing'}"`
  );
  for (const row of result.report) {
    console.log(
      `  - ${row.package}: declared=${row.declared} installed=${row.installed} peer(vite)=${row.vitePeer} [${row.status}]`
    );
  }
  if (!result.ok) {
    console.error('\n[check-vite-deps] Dependency conflicts found:');
    for (const issue of result.issues) {
      console.error(`  ✖ ${issue}`);
    }
    process.exit(1);
  }
  console.log('\n[check-vite-deps] All Vite plugins and Tailwind versions are compatible.');
}
