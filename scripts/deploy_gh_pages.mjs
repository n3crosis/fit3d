#!/usr/bin/env node
/**
 * Builds dist/ and publishes it directly to the local & remote `gh-pages` branch
 * using an isolated temporary Git index (leaves `main` working tree & index 100% untouched,
 * and natively supports SHA-256 Git repositories).
 */
import { execFileSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';

const rootDir = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const distDir = path.join(rootDir, 'dist');
const shouldPush = !process.argv.includes('--no-push');

function run(cmd, args, opts = {}) {
  const out = execFileSync(cmd, args, {
    cwd: rootDir,
    encoding: 'utf8',
    stdio: opts.stdio || 'pipe',
    env: { ...process.env, ...(opts.env || {}) },
  });
  return (out || '').trim();
}

// 1. Build production bundle into dist/
console.log('Building production bundle for gh-pages...');
run('npm', ['run', 'build'], { stdio: 'inherit' });

if (!fs.existsSync(path.join(distDir, 'index.html'))) {
  throw new Error('dist/index.html missing after build');
}
// Ensure .nojekyll exists in dist/
fs.writeFileSync(path.join(distDir, '.nojekyll'), '');

// 2. Stage all files in dist/ into an isolated temporary git index
const tmpIndex = path.join(os.tmpdir(), `fit3d-gh-pages-index-${process.pid}`);
try {
  if (fs.existsSync(tmpIndex)) fs.unlinkSync(tmpIndex);

  const env = {
    GIT_INDEX_FILE: tmpIndex,
    GIT_WORK_TREE: distDir,
  };

  run('git', ['add', '-A', '.'], { env });
  const treeSha = run('git', ['write-tree'], { env });

  // Check if gh-pages already exists as a parent commit
  let parentArgs = [];
  try {
    const prev = run('git', ['rev-parse', '--verify', 'refs/heads/gh-pages']);
    if (prev) parentArgs = ['-p', prev];
  } catch {
    // First gh-pages commit (orphan branch)
  }

  let mainShort = 'HEAD';
  try {
    mainShort = run('git', ['rev-parse', '--short', 'HEAD']);
  } catch {
    // ignore
  }

  const msg = `Deploy fit3d static site from main@${mainShort}`;
  const commitSha = run('git', ['commit-tree', treeSha, ...parentArgs, '-m', msg]);
  run('git', ['update-ref', 'refs/heads/gh-pages', commitSha]);

  console.log(`Updated local branch gh-pages -> ${commitSha.slice(0, 10)}`);

  if (shouldPush) {
    console.log('Pushing gh-pages to origin...');
    run('git', ['push', '-u', 'origin', 'gh-pages'], { stdio: 'inherit' });
    console.log('Successfully pushed gh-pages!');
  }
} finally {
  if (fs.existsSync(tmpIndex)) fs.unlinkSync(tmpIndex);
}
