import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { makeVideo } from '../fixtures/make-video.js';
import * as api from '../dist/index.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BIN = path.join(ROOT, 'bin', 'remake-anything.js');
const hasFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0;

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'remake-mcp-wizard-'));
test.after(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

let refVideo = '';
let goodVideo = '';
let badVideo = '';
if (hasFfmpeg) {
  refVideo = makeVideo(path.join(tmpDir, 'ref.mp4'), [
    { color: 'red', d: 2 },
    { color: 'blue', d: 1.5 },
    { color: 'green', d: 2.5 },
  ]);
  goodVideo = makeVideo(
    path.join(tmpDir, 'good.mp4'),
    [
      { color: '#e01010', d: 2.05 },
      { color: '#1010e0', d: 1.45 },
      { color: '#10a010', d: 2.5 },
    ],
    { boxSpeed: 110 },
  );
  badVideo = makeVideo(
    path.join(tmpDir, 'bad.mp4'),
    [
      { color: 'yellow', d: 3 },
      { color: 'purple', d: 3 },
    ],
    { boxSpeed: 0, audio: false },
  );
}

test('v0.1.2 exports, zero-dependency invariant, server.json, action.yml, pyproject.toml, and OpenSSF governance files', () => {
  assert.equal(typeof api.runWizard, 'function');
  assert.equal(api.wizard, api.runWizard);
  assert.equal(typeof api.startMcpServer, 'function');
  assert.equal(typeof api.handleMcpMessage, 'function');
  assert.equal(api.MCP_TOOLS.length, 3);

  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const lock = JSON.parse(fs.readFileSync(path.join(ROOT, 'package-lock.json'), 'utf8'));
  const serverJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'server.json'), 'utf8'));

  assert.equal(pkg.version, '0.1.2');
  assert.equal(lock.version, '0.1.2');
  assert.equal(lock.packages[''].version, '0.1.2');
  assert.equal(pkg.dependencies, undefined, 'must keep 0 runtime npm dependencies');
  assert.equal(pkg.homepage, 'https://kimsang-agent-suite.vercel.app/#remake-anything');
  assert.ok(pkg.files.includes('server.json'));

  assert.equal(serverJson.$schema, 'https://static.modelcontextprotocol.io/schemas/2025-07-09/server.schema.json');
  assert.equal(serverJson.name, 'io.github.kim40404/remake-anything');
  assert.equal(serverJson.version, '0.1.2');
  assert.ok(serverJson.description.length > 10 && serverJson.description.length <= 100);
  assert.equal(serverJson.packages[0].identifier, 'remake-anything');
  assert.equal(serverJson.packages[0].version, '0.1.2');
  assert.equal(serverJson.packages[0].transport.type, 'stdio');
  assert.deepEqual(serverJson.packages[0].package_arguments, [{ type: 'positional', value: 'mcp' }]);

  for (const rel of [
    'action.yml',
    'pyproject.toml',
    'SECURITY.md',
    'CODE_OF_CONDUCT.md',
    '.github/dependabot.yml',
    '.github/workflows/scorecard.yml',
    '.github/workflows/ci.yml',
  ]) {
    assert.ok(fs.existsSync(path.join(ROOT, rel)), `expected ${rel} to exist`);
  }
});

test('CLI with 0 args in non-TTY prints help and exits 0 without hanging on stdin', () => {
  const res = spawnSync(process.execPath, [BIN], { encoding: 'utf8', timeout: 10000 });
  assert.equal(res.status, 0, res.stderr);
  assert.match(res.stdout, /remake-anything — reference video/);
  assert.match(res.stdout, /remake-anything wizard/);
  assert.match(res.stdout, /remake-anything mcp/);
});

test('remake-anything wizard works with piped stdin for scaffold (1), analyze (2), score (3), and invalid input', { skip: !hasFfmpeg && 'ffmpeg not installed' }, () => {
  // Option 1: Deconstruct & scaffold Remotion project
  const wizScaffoldDir = path.join(tmpDir, 'wiz-remake');
  const res1 = spawnSync(process.execPath, [BIN, 'wizard'], {
    input: `1\n${refVideo}\n${wizScaffoldDir}\n`,
    encoding: 'utf8',
    timeout: 60000,
  });
  assert.equal(res1.status, 0, res1.stderr || res1.stdout);
  assert.match(res1.stdout, /Deconstruct a reference \.mp4 & scaffold an editable Remotion TSX project/);
  assert.ok(fs.existsSync(path.join(wizScaffoldDir, 'src', 'timeline.ts')));
  assert.ok(fs.existsSync(path.join(wizScaffoldDir, 'src', 'shots', 'Shot01.tsx')));
  assert.ok(fs.existsSync(path.join(wizScaffoldDir, 'reference.mp4')));

  // Option 2: Analyze reference video
  const wizAnalyzeDir = path.join(tmpDir, 'wiz-analysis');
  const res2 = spawnSync(process.execPath, [BIN, 'wizard'], {
    input: `2\n"${refVideo}"\n${wizAnalyzeDir}\n`,
    encoding: 'utf8',
    timeout: 60000,
  });
  assert.equal(res2.status, 0, res2.stderr || res2.stdout);
  assert.ok(fs.existsSync(path.join(wizAnalyzeDir, 'analysis.json')));
  assert.ok(fs.existsSync(path.join(wizAnalyzeDir, 'REMAKE.md')));

  // Option 3: Score candidate against reference across 6 axes
  const wizScoreDir = path.join(tmpDir, 'wiz-score');
  const res3 = spawnSync(process.execPath, [BIN, 'wizard'], {
    input: `3\n${refVideo}\n${goodVideo}\n${wizScoreDir}\n`,
    encoding: 'utf8',
    timeout: 60000,
  });
  assert.equal(res3.status, 0, res3.stderr || res3.stdout);
  assert.match(res3.stdout, /Score \d+\/100/);
  assert.ok(fs.existsSync(path.join(wizScoreDir, 'score.html')));
  assert.ok(fs.existsSync(path.join(wizScoreDir, 'score.json')));

  // Invalid menu selection exits 1 cleanly
  const resInvalid = spawnSync(process.execPath, [BIN, 'wizard'], {
    input: '9\n',
    encoding: 'utf8',
    timeout: 10000,
  });
  assert.equal(resInvalid.status, 1);
  assert.match(resInvalid.stderr, /Invalid selection/);
});

test('remake-anything mcp serves strictly valid JSON-RPC 2.0 over stdio for initialize, tools/list, and tools/call', { skip: !hasFfmpeg && 'ffmpeg not installed' }, () => {
  const mcpAnalyzeDir = path.join(tmpDir, 'mcp-ana');
  const mcpScaffoldDir = path.join(tmpDir, 'mcp-scaffold');
  const mcpScoreDir = path.join(tmpDir, 'mcp-score');

  const requests = [
    {
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2024-11-05',
        capabilities: {},
        clientInfo: { name: 'unit-test', version: '1.0.0' },
      },
    },
    {
      jsonrpc: '2.0',
      id: 2,
      method: 'initialize',
      params: {
        protocolVersion: '2025-06-18',
        capabilities: {},
        clientInfo: { name: 'unit-test', version: '1.0.0' },
      },
    },
    {
      jsonrpc: '2.0',
      method: 'notifications/initialized',
    },
    {
      jsonrpc: '2.0',
      id: 3,
      method: 'ping',
    },
    {
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/list',
    },
    {
      jsonrpc: '2.0',
      id: 5,
      method: 'tools/call',
      params: {
        name: 'remake_anything_analyze_video',
        arguments: {
          videoPath: refVideo,
          outDir: mcpAnalyzeDir,
        },
      },
    },
    {
      jsonrpc: '2.0',
      id: 6,
      method: 'tools/call',
      params: {
        name: 'remake_anything_scaffold_project',
        arguments: {
          videoPath: refVideo,
          outDir: mcpScaffoldDir,
        },
      },
    },
    {
      jsonrpc: '2.0',
      id: 7,
      method: 'tools/call',
      params: {
        name: 'remake_anything_score_videos',
        arguments: {
          referencePath: refVideo,
          candidatePath: badVideo,
          outDir: mcpScoreDir,
          minScore: 85,
        },
      },
    },
    {
      jsonrpc: '2.0',
      id: 8,
      method: 'tools/call',
      params: {
        name: 'non_existent_tool',
        arguments: {},
      },
    },
    {
      jsonrpc: '2.0',
      id: 9,
      method: 'unknown/method',
    },
  ];

  const stdinPayload = requests.map((r) => JSON.stringify(r)).join('\n') + '\n';
  const proc = spawnSync(process.execPath, [BIN, 'mcp'], {
    input: stdinPayload,
    encoding: 'utf8',
    timeout: 120000,
  });
  assert.equal(proc.status, 0, proc.stderr);

  const lines = proc.stdout
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  // 10 sent messages minus 1 notification = exactly 9 JSON-RPC response lines
  assert.equal(lines.length, 9, `Expected 9 JSON-RPC lines, got ${lines.length}:\n${proc.stdout}`);
  const responses = lines.map((line) => JSON.parse(line));
  for (const r of responses) {
    assert.equal(r.jsonrpc, '2.0');
  }

  const byId = new Map(responses.map((r) => [r.id, r]));

  // Verify 2024-11-05 and 2025-06-18 protocol negotiation
  assert.equal(byId.get(1).result.protocolVersion, '2024-11-05');
  assert.equal(byId.get(1).result.serverInfo.version, '0.1.2');
  assert.equal(byId.get(2).result.protocolVersion, '2025-06-18');

  // Verify ping
  assert.deepEqual(byId.get(3).result, {});

  // Verify tools/list exposes all 3 tools
  const toolNames = byId.get(4).result.tools.map((t) => t.name);
  assert.deepEqual(toolNames, [
    'remake_anything_analyze_video',
    'remake_anything_scaffold_project',
    'remake_anything_score_videos',
  ]);

  // Verify remake_anything_analyze_video response
  const anaPayload = JSON.parse(byId.get(5).result.content[0].text);
  assert.equal(byId.get(5).result.isError, false);
  assert.equal(anaPayload.resolution.width, 640);
  assert.equal(anaPayload.resolution.height, 360);
  assert.equal(anaPayload.fps, 30);
  assert.equal(anaPayload.shots.length, 3);
  assert.deepEqual(anaPayload.shots.map((s) => s.frames), [60, 45, 75]);
  assert.ok(anaPayload.shots[0].dominantHexPalette.length > 0);
  assert.ok(anaPayload.audioBeatCount > 0);
  assert.ok(fs.existsSync(path.join(mcpAnalyzeDir, 'analysis.json')));

  // Verify remake_anything_scaffold_project response
  const scafPayload = JSON.parse(byId.get(6).result.content[0].text);
  assert.equal(byId.get(6).result.isError, false);
  assert.equal(scafPayload.shotCount, 3);
  assert.ok(scafPayload.files.includes('src/timeline.ts'));
  assert.ok(fs.existsSync(path.join(mcpScaffoldDir, 'src', 'Remake.tsx')));

  // Verify remake_anything_score_videos response
  const scorePayload = JSON.parse(byId.get(7).result.content[0].text);
  assert.equal(byId.get(7).result.isError, false);
  assert.ok(scorePayload.score <= 50, `expected low score for badVideo, got ${scorePayload.score}`);
  assert.equal(scorePayload.passed, false);
  assert.equal(scorePayload.minScore, 85);
  assert.ok(Array.isArray(scorePayload.advice) && scorePayload.advice.length > 0);
  assert.ok(fs.existsSync(path.join(mcpScoreDir, 'score.html')));

  // Verify error handling
  assert.equal(byId.get(8).error.code, -32602);
  assert.equal(byId.get(9).error.code, -32601);
});
