export {
  FFMPEG,
  FFPROBE,
  exec,
  probe,
  rgbFrames,
  audioEnvelope,
  extractFrame,
  type VideoMetadata,
  type ExecOptions,
  type ExecResult,
  type RgbFramesOptions,
  type RgbFramesResult,
  type AudioEnvelopeOptions,
  type AudioEnvelopeResult,
  type ExtractFrameOptions,
} from './ff.js';

export {
  rgbToLab,
  deltaE,
  toHex,
  hexToRgb,
  meanLab,
  luma,
  kmeans,
  type RgbTuple,
  type LabTuple,
  type PaletteSwatch,
  type KMeansCluster,
} from './color.js';

export {
  detectCuts,
  onsets,
  estimateBpm,
  frameDiff,
  shotStats,
  motionLabel,
  analyze,
  analyzeVideo,
  brief,
  type MotionLabel,
  type DetectCutsOptions,
  type OnsetsOptions,
  type ShotStats,
  type ShotSegment,
  type AnalyzeOptions,
  type VideoAnalysis,
} from './analyze.js';

export {
  brandFromAnalysis,
  scaffold,
  scaffoldRemotionProject,
  type BrandPalette,
  type ScaffoldOptions,
  type ScaffoldTarget,
} from './scaffold.js';

export {
  WEIGHTS,
  ssimSeries,
  cutF1,
  pearson,
  score,
  scoreVideos,
  compareVideo,
  renderComparisonVideo,
  renderScoreHtml,
  type ComponentScores,
  type ComponentWeights,
  type SsimOptions,
  type CutF1Result,
  type CutComparison,
  type ShotScore,
  type ScoreOptions,
  type CompareVideoOptions,
  type SimilarityReport,
} from './score.js';

export {
  parseArgs,
  main,
  type ParsedArgs,
} from './cli.js';

export {
  runWizard,
  wizard,
  type WizardChoice,
  type WizardOptions,
} from './wizard.js';

export {
  MCP_SERVER_INFO,
  SUPPORTED_MCP_PROTOCOL_VERSIONS,
  MCP_TOOLS,
  handleMcpMessage,
  startMcpServer,
  type McpToolDefinition,
  type McpServerOptions,
  type JsonRpcId,
  type JsonRpcRequest,
  type JsonRpcSuccessResponse,
  type JsonRpcErrorResponse,
  type JsonRpcResponse,
} from './mcp-server.js';
