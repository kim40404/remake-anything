import fs from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline/promises';
import { analyze } from './analyze.js';
import { scaffold } from './scaffold.js';
import { score } from './score.js';

export const MCP_SERVER_INFO = {
  name: 'remake-anything',
  version: '0.1.2',
} as const;

export const SUPPORTED_MCP_PROTOCOL_VERSIONS = [
  '2025-06-18',
  '2025-03-26',
  '2024-11-05',
] as const;

export interface McpToolDefinition {
  name: string;
  description: string;
  inputSchema: {
    type: 'object';
    properties: Record<string, { type: string; description: string }>;
    required: string[];
    additionalProperties: boolean;
  };
}

export const MCP_TOOLS: readonly McpToolDefinition[] = [
  {
    name: 'remake_anything_analyze_video',
    description:
      'Analyze a reference video with FFmpeg scene-cut detection, CIELAB perceptual color palette clustering, motion energy measurement, and audio beat onset tracking.',
    inputSchema: {
      type: 'object',
      properties: {
        videoPath: {
          type: 'string',
          description: 'Path to the reference video file (.mp4, .mov, .webm).',
        },
        outDir: {
          type: 'string',
          description:
            'Optional directory to write analysis.json, REMAKE.md, and midpoint shot-NN.png keyframes.',
        },
      },
      required: ['videoPath'],
      additionalProperties: false,
    },
  },
  {
    name: 'remake_anything_scaffold_project',
    description:
      'Deconstruct a reference video and scaffold a strict TypeScript Remotion TSX project locked to its exact shot timeline, CIELAB brand palette, and audio beats.',
    inputSchema: {
      type: 'object',
      properties: {
        videoPath: {
          type: 'string',
          description: 'Path to the reference video file (.mp4, .mov, .webm).',
        },
        outDir: {
          type: 'string',
          description: 'Target directory where the editable Remotion TSX project will be written.',
        },
      },
      required: ['videoPath', 'outDir'],
      additionalProperties: false,
    },
  },
  {
    name: 'remake_anything_score_videos',
    description:
      'Score a candidate remake video against a reference video across 6 perceptual axes (SSIM, CIELAB deltaE, Cut F1, Motion, Audio, Duration) and return per-shot diagnostics and prioritized remediation advice.',
    inputSchema: {
      type: 'object',
      properties: {
        referencePath: {
          type: 'string',
          description: 'Path to the original reference video file.',
        },
        candidatePath: {
          type: 'string',
          description: 'Path to the rendered candidate video file to evaluate.',
        },
        outDir: {
          type: 'string',
          description:
            'Optional directory to write score.json, visual score.html diff report, and side-by-side shot keyframes.',
        },
        minScore: {
          type: 'number',
          description: 'Optional minimum passing composite similarity score (0-100).',
        },
      },
      required: ['referencePath', 'candidatePath'],
      additionalProperties: false,
    },
  },
];

export type JsonRpcId = string | number | null;

export interface JsonRpcRequest {
  jsonrpc: '2.0';
  id?: JsonRpcId;
  method: string;
  params?: Record<string, unknown>;
}

export interface JsonRpcSuccessResponse {
  jsonrpc: '2.0';
  id: JsonRpcId;
  result: unknown;
}

export interface JsonRpcErrorResponse {
  jsonrpc: '2.0';
  id: JsonRpcId;
  error: {
    code: number;
    message: string;
    data?: unknown;
  };
}

export type JsonRpcResponse = JsonRpcSuccessResponse | JsonRpcErrorResponse;

export interface McpServerOptions {
  input?: NodeJS.ReadableStream;
  output?: NodeJS.WritableStream;
}

function requireFilePath(val: unknown, fieldName: string): string {
  if (typeof val !== 'string' || val.trim().length === 0) {
    throw new Error(`Missing or invalid required string parameter "${fieldName}".`);
  }
  const resolved = path.resolve(val.trim());
  if (!fs.existsSync(resolved)) {
    throw new Error(`File not found for "${fieldName}": ${val}`);
  }
  return resolved;
}

function optionalDirPath(val: unknown, fieldName: string): string | undefined {
  if (val === undefined || val === null || val === '') {
    return undefined;
  }
  if (typeof val !== 'string') {
    throw new Error(`Parameter "${fieldName}" must be a string when provided.`);
  }
  return path.resolve(val.trim());
}

async function executeMcpTool(
  toolName: string,
  args: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  switch (toolName) {
    case 'remake_anything_analyze_video': {
      const videoPath = requireFilePath(args.videoPath, 'videoPath');
      const outDir = optionalDirPath(args.outDir, 'outDir');
      const result = await analyze(videoPath, { outDir });
      return {
        source: result.source,
        videoPath,
        outDir: outDir ?? null,
        resolution: {
          width: result.width,
          height: result.height,
          label: `${result.width}x${result.height}`,
        },
        width: result.width,
        height: result.height,
        fps: result.fps,
        duration: result.duration,
        hasAudio: result.hasAudio,
        audioBeatCount: result.beats.length,
        bpm: result.bpm,
        cutsOnBeat: result.cutsOnBeat,
        cuts: result.cuts,
        shots: result.shots.map((s) => ({
          index: s.index,
          start: s.start,
          end: s.end,
          duration: s.duration,
          frames: s.frames,
          motion: s.motion,
          motionLabel: s.motionLabel,
          brightness: s.brightness,
          lab: s.lab,
          dominantHexPalette: s.palette.map((p) => p.hex),
          palette: s.palette,
          keyframe: s.keyframe ?? null,
        })),
      };
    }

    case 'remake_anything_scaffold_project': {
      const videoPath = requireFilePath(args.videoPath, 'videoPath');
      if (typeof args.outDir !== 'string' || args.outDir.trim().length === 0) {
        throw new Error('Missing or invalid required string parameter "outDir".');
      }
      const outDir = path.resolve(args.outDir.trim());
      const analysisDir = path.join(outDir, '.analysis');
      const analysis = await analyze(videoPath, { outDir: analysisDir });
      const files = scaffold(analysis, analysisDir, outDir);

      const ext = path.extname(videoPath) || '.mp4';
      const refDest = path.join(outDir, `reference${ext}`);
      if (path.resolve(videoPath) !== path.resolve(refDest)) {
        fs.copyFileSync(videoPath, refDest);
      }
      if (ext !== '.mp4') {
        const pkgFile = path.join(outDir, 'package.json');
        fs.writeFileSync(
          pkgFile,
          fs.readFileSync(pkgFile, 'utf8').replace('reference.mp4', `reference${ext}`),
        );
      }
      fs.appendFileSync(path.join(outDir, '.gitignore'), `reference${ext}\n.analysis/\n`);

      return {
        videoPath,
        outDir,
        resolution: { width: analysis.width, height: analysis.height },
        fps: analysis.fps,
        duration: analysis.duration,
        shotCount: analysis.shots.length,
        audioBeatCount: analysis.beats.length,
        files,
      };
    }

    case 'remake_anything_score_videos': {
      const referencePath = requireFilePath(args.referencePath, 'referencePath');
      const candidatePath = requireFilePath(args.candidatePath, 'candidatePath');
      const outDir = optionalDirPath(args.outDir, 'outDir') ?? null;
      let minScore: number | null = null;
      if (args.minScore !== undefined && args.minScore !== null) {
        if (typeof args.minScore !== 'number' || Number.isNaN(args.minScore)) {
          throw new Error('Parameter "minScore" must be a valid number.');
        }
        minScore = args.minScore;
      }

      const report = await score(referencePath, candidatePath, { outDir });
      const passed = minScore !== null ? report.score >= minScore : true;

      return {
        score: report.score,
        passed,
        minScore,
        components: report.components,
        weights: report.weights,
        cuts: report.cuts,
        shots: report.shots,
        advice: report.advice,
        outDir,
        htmlReport: outDir ? path.join(outDir, 'score.html') : null,
      };
    }

    default:
      throw new UnknownToolError(toolName);
  }
}

class UnknownToolError extends Error {
  constructor(toolName: string) {
    super(`Unknown tool: ${toolName}`);
    this.name = 'UnknownToolError';
  }
}

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export async function handleMcpMessage(rawMessage: unknown): Promise<JsonRpcResponse | null> {
  if (!isObjectRecord(rawMessage)) {
    return {
      jsonrpc: '2.0',
      id: null,
      error: { code: -32600, message: 'Invalid Request' },
    };
  }

  const hasId = Object.prototype.hasOwnProperty.call(rawMessage, 'id') && rawMessage.id !== undefined;
  const id: JsonRpcId =
    typeof rawMessage.id === 'string' || typeof rawMessage.id === 'number' || rawMessage.id === null
      ? rawMessage.id
      : null;

  if (rawMessage.jsonrpc !== '2.0' || typeof rawMessage.method !== 'string') {
    return {
      jsonrpc: '2.0',
      id,
      error: { code: -32600, message: 'Invalid Request' },
    };
  }

  const method = rawMessage.method;
  const params = isObjectRecord(rawMessage.params) ? rawMessage.params : {};

  // JSON-RPC notifications (no `id`) must never emit a response frame on stdout.
  if (!hasId) {
    return null;
  }

  switch (method) {
    case 'initialize': {
      const requestedVersion =
        typeof params.protocolVersion === 'string' ? params.protocolVersion : undefined;
      const negotiatedVersion =
        requestedVersion &&
        (SUPPORTED_MCP_PROTOCOL_VERSIONS as readonly string[]).includes(requestedVersion)
          ? requestedVersion
          : '2025-06-18';

      return {
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: negotiatedVersion,
          capabilities: {
            tools: { listChanged: false },
          },
          serverInfo: MCP_SERVER_INFO,
        },
      };
    }

    case 'ping':
      return {
        jsonrpc: '2.0',
        id,
        result: {},
      };

    case 'tools/list':
      return {
        jsonrpc: '2.0',
        id,
        result: {
          tools: MCP_TOOLS,
        },
      };

    case 'tools/call': {
      const toolName = typeof params.name === 'string' ? params.name : '';
      if (!toolName) {
        return {
          jsonrpc: '2.0',
          id,
          error: { code: -32602, message: 'Missing required tool parameter "name".' },
        };
      }
      const toolArgs = isObjectRecord(params.arguments) ? params.arguments : {};
      try {
        const payload = await executeMcpTool(toolName, toolArgs);
        return {
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
            structuredContent: payload,
            isError: false,
          },
        };
      } catch (err: unknown) {
        if (err instanceof UnknownToolError) {
          return {
            jsonrpc: '2.0',
            id,
            error: { code: -32602, message: err.message },
          };
        }
        const message = err instanceof Error ? err.message : String(err);
        return {
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: message }],
            isError: true,
          },
        };
      }
    }

    default:
      return {
        jsonrpc: '2.0',
        id,
        error: { code: -32601, message: `Method not found: ${method}` },
      };
  }
}

/**
 * Start the zero-dependency newline-delimited JSON-RPC 2.0 MCP server over stdio.
 * Keeps `output` strictly free of non-JSON-RPC output.
 */
export async function startMcpServer(options: McpServerOptions = {}): Promise<number> {
  const input = options.input ?? process.stdin;
  const output = options.output ?? process.stdout;

  const rl = createInterface({
    input,
    crlfDelay: Infinity,
    terminal: false,
  });

  try {
    for await (const rawLine of rl) {
      const line = rawLine.trim();
      if (!line) continue;

      let parsed: unknown;
      try {
        parsed = JSON.parse(line);
      } catch {
        const parseErr: JsonRpcErrorResponse = {
          jsonrpc: '2.0',
          id: null,
          error: { code: -32700, message: 'Parse error' },
        };
        output.write(`${JSON.stringify(parseErr)}\n`);
        continue;
      }

      if (Array.isArray(parsed)) {
        if (parsed.length === 0) {
          const invalidBatch: JsonRpcErrorResponse = {
            jsonrpc: '2.0',
            id: null,
            error: { code: -32600, message: 'Invalid Request' },
          };
          output.write(`${JSON.stringify(invalidBatch)}\n`);
          continue;
        }
        const responses: JsonRpcResponse[] = [];
        for (const item of parsed) {
          const res = await handleMcpMessage(item);
          if (res !== null) responses.push(res);
        }
        if (responses.length > 0) {
          output.write(`${JSON.stringify(responses)}\n`);
        }
        continue;
      }

      const response = await handleMcpMessage(parsed);
      if (response !== null) {
        output.write(`${JSON.stringify(response)}\n`);
      }
    }
    return 0;
  } finally {
    rl.close();
  }
}
