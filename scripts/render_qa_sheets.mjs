#!/usr/bin/env node
/**
 * Tier-4 Reusable Multi-Phase / Multi-Angle Visual QA Contact Sheet Renderer
 *
 * Serves production `dist/`, launches headless Chrome CDP (SwiftShader WebGL),
 * awaits lazy GLB loading via `window.__STUDIO__.selectExerciseByIdAsync(id, phase)`,
 * captures unobstructed 3D viewport screenshots across requested phases & camera angles,
 * and stitches paginated 3x5 labeled contact sheets via Python Pillow.
 *
 * Usage:
 *   node scripts/render_qa_sheets.mjs --ids=0009,0025,0043 --phases=0.0,0.5 --angles=hero,side --out=/tmp/qa
 *   node scripts/render_qa_sheets.mjs --kinds=legPressMachine,legExtensionMachine --phases=0.0,0.5 --out=/tmp/qa
 *   node scripts/render_qa_sheets.mjs --curated --phases=0.5 --out=/tmp/qa_curated
 */

import http from 'http';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawn, execFileSync } from 'child_process';
import { COMMERCIAL_GYM_LIBRARY, COMMERCIAL_BY_ID } from '../src/engine/CommercialGymCatalog.js';
import { compileExerciseAnimation } from '../src/engine/ExerciseCompiler.js';

const REPO_ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const DIST_DIR = path.join(REPO_ROOT, 'dist');
const CHROME_BIN = fs.existsSync('/usr/bin/google-chrome-stable')
  ? '/usr/bin/google-chrome-stable'
  : '/usr/bin/google-chrome';

const args = process.argv.slice(2);
function readArg(prefix, fallback = null) {
  const hit = args.find((a) => a.startsWith(prefix));
  return hit ? hit.slice(prefix.length) : fallback;
}

const idsArg = readArg('--ids=', null);
const kindsArg = readArg('--kinds=', null);
const perKind = Math.max(1, parseInt(readArg('--per-kind=', '1'), 10) || 1);
const useCurated = args.includes('--curated');
const phases = (readArg('--phases=', '0.5') || '0.5')
  .split(',')
  .map((s) => parseFloat(s.trim()))
  .filter((n) => !Number.isNaN(n));
const angles = (readArg('--angles=', 'hero') || 'hero')
  .split(',')
  .map((s) => s.trim().toLowerCase())
  .filter(Boolean);
const cols = Math.max(1, parseInt(readArg('--cols=', '3'), 10) || 3);
const rows = Math.max(1, parseInt(readArg('--rows=', '5'), 10) || 5);
const tileArg = readArg('--tile=', '560x400');
const [tileW, tileH] = tileArg.split('x').map((n) => parseInt(n, 10) || 480);
const outDir = path.resolve(readArg('--out=', path.join(os.tmpdir(), 'fit3d_qa_sheets')));
const titlePrefix = readArg('--title=', 'Fit3D Visual QA');

const allExercises = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'public/data/exercises.json'), 'utf8'));
const exById = new Map(allExercises.map((e) => [e.id, e]));

function buildCaseList() {
  const pickedIds = [];
  const seen = new Set();
  const pushId = (id) => {
    if (!exById.has(id) || seen.has(id)) return;
    seen.add(id);
    pickedIds.push(id);
  };

  if (idsArg) {
    for (const id of idsArg.split(',').map((s) => s.trim()).filter(Boolean)) pushId(id);
  }
  if (kindsArg) {
    const wantedKinds = kindsArg.split(',').map((s) => s.trim()).filter(Boolean);
    const kindCounts = new Map();
    // Prefer curated exercises first for cleaner labels
    const ordered = [
      ...COMMERCIAL_GYM_LIBRARY.map((c) => exById.get(c.id)).filter(Boolean),
      ...allExercises.filter((e) => !COMMERCIAL_BY_ID.has(e.id)),
    ];
    for (const ex of ordered) {
      const spec = compileExerciseAnimation(ex);
      if (!wantedKinds.includes(spec.equipmentKind)) continue;
      const cur = kindCounts.get(spec.equipmentKind) || 0;
      if (cur >= perKind) continue;
      kindCounts.set(spec.equipmentKind, cur + 1);
      pushId(ex.id);
    }
  }
  if (useCurated || pickedIds.length === 0) {
    if (pickedIds.length === 0) {
      for (const item of COMMERCIAL_GYM_LIBRARY) pushId(item.id);
    }
  }

  const cases = [];
  for (const id of pickedIds) {
    const ex = exById.get(id);
    const spec = compileExerciseAnimation(ex);
    const baseTitle = (spec.displayTitle || ex.name).slice(0, 26);
    for (const phase of phases) {
      for (const angle of angles) {
        cases.push({
          id,
          phase,
          angle,
          kind: spec.equipmentKind,
          label: `${id} ${baseTitle} [${spec.equipmentKind}] p=${phase.toFixed(2)} ${angle}`,
        });
      }
    }
  }
  return cases;
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.glb': 'model/gltf-binary',
  '.zbin': 'application/octet-stream',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.wasm': 'application/wasm',
};

function startServer(rootDir) {
  const server = http.createServer((req, res) => {
    const clean = (req.url || '/').split('?')[0];
    const rel = clean === '/' ? '/index.html' : decodeURIComponent(clean);
    const fp = path.resolve(rootDir, '.' + rel);
    if (!fp.startsWith(path.resolve(rootDir)) || !fs.existsSync(fp) || !fs.statSync(fp).isFile()) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(fp).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    fs.createReadStream(fp).pipe(res);
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port })));
}

async function launchChrome() {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fit3d-qa-sheets-'));
  const proc = spawn(
    CHROME_BIN,
    [
      '--headless=new',
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--use-gl=angle',
      '--use-angle=swiftshader',
      '--enable-webgl',
      '--ignore-gpu-blocklist',
      '--window-size=900,640',
      '--remote-debugging-port=0',
      `--user-data-dir=${userDataDir}`,
      'about:blank',
    ],
    { stdio: ['ignore', 'pipe', 'pipe'] }
  );

  const port = await new Promise((resolve, reject) => {
    let buf = '';
    const timeout = setTimeout(() => reject(new Error('Chrome launch timeout')), 20000);
    const onData = (d) => {
      buf += d.toString();
      const m = buf.match(/ws:\/\/127\.0\.0\.1:(\d+)\//);
      if (m) {
        clearTimeout(timeout);
        resolve(Number(m[1]));
      }
    };
    proc.stderr.on('data', onData);
    proc.stdout.on('data', onData);
    proc.on('exit', (c) => {
      clearTimeout(timeout);
      reject(new Error(`Chrome exited ${c}`));
    });
  });

  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const pageTarget = targets.find((t) => t.type === 'page') || targets[0];
  const ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
  await new Promise((r, j) => {
    ws.addEventListener('open', r);
    ws.addEventListener('error', j);
  });

  let nextId = 1;
  const pending = new Map();
  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(typeof ev.data === 'string' ? ev.data : ev.data.toString());
    if (msg.id && pending.has(msg.id)) {
      const { res, rej } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) rej(new Error(msg.error.message));
      else res(msg.result);
    }
  });
  const send = (method, params = {}) =>
    new Promise((res, rej) => {
      const id = nextId++;
      pending.set(id, { res, rej });
      ws.send(JSON.stringify({ id, method, params }));
    });

  return {
    proc,
    ws,
    send,
    cleanup: () => {
      try { ws.close(); } catch {}
      try { proc.kill('SIGKILL'); } catch {}
      try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
    },
  };
}

async function main() {
  if (!fs.existsSync(path.join(DIST_DIR, 'index.html'))) {
    throw new Error('dist/index.html missing. Run `npm run build` first.');
  }
  const cases = buildCaseList();
  if (cases.length === 0) {
    throw new Error('No exercises matched the given filters.');
  }

  const shotsDir = path.join(outDir, 'shots');
  fs.mkdirSync(shotsDir, { recursive: true });
  console.log(`Rendering ${cases.length} QA tile(s) into ${outDir} ...`);

  const { server, port } = await startServer(DIST_DIR);
  const chrome = await launchChrome();
  try {
    await chrome.send('Page.enable');
    await chrome.send('Runtime.enable');
    await chrome.send('Emulation.setDeviceMetricsOverride', {
      width: 900,
      height: 640,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await chrome.send('Page.navigate', { url: `http://127.0.0.1:${port}/` });

    // Wait for window.__STUDIO__
    const t0 = Date.now();
    let ready = false;
    while (Date.now() - t0 < 45000) {
      const r = await chrome.send('Runtime.evaluate', {
        expression: `Boolean(window.__STUDIO__ && window.__STUDIO__.rig && window.__STUDIO__.equipment)`,
        returnByValue: true,
      });
      if (r?.result?.value) {
        ready = true;
        break;
      }
      await new Promise((r) => setTimeout(r, 200));
    }
    if (!ready) throw new Error('Timed out waiting for window.__STUDIO__');

    // Hide all HUD/sidebar panels so viewport fills 100% unobstructed
    await chrome.send('Runtime.evaluate', {
      expression: `(async () => {
        await window.__STUDIO__.equipment.whenReady();
        for (const sel of ['#side-panel', '#hero-overlay', '#viewport-toolbar', '#playback-dock', '#muscle-inspector', '#loader-overlay']) {
          document.querySelectorAll(sel).forEach((el) => { el.style.display = 'none'; });
        }
        window.dispatchEvent(new Event('resize'));
        return true;
      })()`,
      awaitPromise: true,
      returnByValue: true,
    });
    await new Promise((r) => setTimeout(r, 150));

    for (let i = 0; i < cases.length; i++) {
      const c = cases[i];
      await chrome.send('Runtime.evaluate', {
        expression: `(async () => {
          const s = window.__STUDIO__;
          const spec = await s.selectExerciseByIdAsync(${JSON.stringify(c.id)}, ${c.phase});
          const target = spec?.camera?.target || [0, 0.92, 0];
          const heroPos = spec?.camera?.pos || [1.8, 1.4, 2.5];
          const angle = ${JSON.stringify(c.angle)};
          if (angle === 'front') {
            s.setCamera([0, target[1] + 0.12, 2.85], target);
          } else if (angle === 'side') {
            s.setCamera([2.85, target[1] + 0.10, target[2]], target);
          } else if (angle === 'back') {
            s.setCamera([0, target[1] + 0.15, -2.85], target);
          } else {
            s.setCamera(heroPos, target);
          }
          if (s.renderer && s.scene && s.camera) {
            s.renderer.render(s.scene, s.camera);
            s.renderer.render(s.scene, s.camera);
          }
          return true;
        })()`,
        awaitPromise: true,
        returnByValue: true,
      });
      await new Promise((r) => setTimeout(r, 60));
      const shot = await chrome.send('Page.captureScreenshot', { format: 'png' });
      const shotPath = path.join(shotsDir, `${String(i).padStart(4, '0')}_${c.id}_${c.angle}.png`);
      fs.writeFileSync(shotPath, Buffer.from(shot.data, 'base64'));
      c.shotPath = shotPath;
    }
  } finally {
    chrome.cleanup();
    server.close();
  }

  // Stitch paginated contact sheets via Python Pillow
  const metaPath = path.join(outDir, 'manifest.json');
  fs.writeFileSync(metaPath, JSON.stringify({ cases, cols, rows, tileW, tileH, titlePrefix }, null, 2));

  const pyScript = `
import json, math, os
from PIL import Image, ImageDraw

with open(${JSON.stringify(metaPath)}) as f:
    cfg = json.load(f)

cases = cfg["cases"]
cols, rows = cfg["cols"], cfg["rows"]
tw, th = cfg["tileW"], cfg["tileH"]
per_sheet = cols * rows
total_sheets = math.ceil(len(cases) / per_sheet)
out_dir = ${JSON.stringify(outDir)}
sheets = []

for si in range(total_sheets):
    subset = cases[si * per_sheet : (si + 1) * per_sheet]
    r_used = math.ceil(len(subset) / cols)
    header_h = 44
    canvas = Image.new("RGB", (cols * tw, header_h + r_used * th), (15, 18, 25))
    draw = ImageDraw.Draw(canvas)
    title = f"{cfg['titlePrefix']} - Sheet {si + 1}/{total_sheets} ({len(subset)} tiles)"
    draw.text((16, 14), title, fill=(242, 246, 255))
    for idx, c in enumerate(subset):
        r, col = divmod(idx, cols)
        x0, y0 = col * tw, header_h + r * th
        im = Image.open(c["shotPath"]).convert("RGB").resize((tw, th), Image.Resampling.LANCZOS)
        canvas.paste(im, (x0, y0))
        draw.rectangle([x0, y0 + th - 26, x0 + tw, y0 + th], fill=(12, 14, 20))
        draw.rectangle([x0, y0, x0 + tw - 1, y0 + th - 1], outline=(42, 48, 62), width=1)
        draw.text((x0 + 8, y0 + th - 20), c["label"][:66], fill=(235, 240, 250))
    out_png = os.path.join(out_dir, f"sheet_{si + 1:02d}.png")
    canvas.save(out_png, optimize=True)
    sheets.append(out_png)

print(json.dumps(sheets))
`;
  const stitched = JSON.parse(execFileSync('python3', ['-c', pyScript], { encoding: 'utf8' }).trim());
  console.log(`Generated ${stitched.length} contact sheet(s):`);
  for (const s of stitched) console.log(`  - ${s}`);
}

main().catch((err) => {
  console.error('render_qa_sheets FAILED:', err);
  process.exit(1);
});
