/** Data model for ArchDiagram (PHASES.md · Phase 4a). One spec per project. */

export type NodeKind =
  | "service"
  | "queue"
  | "db"
  | "cache"
  | "client"
  | "llm"
  | "gateway"
  | "agent"
  | "human"
  | "source"
  | "guard"
  | "model";

export type DiagramNode = {
  id: string;
  label: string;
  /** Optional second line (mono, muted), e.g. the model or tech. */
  sub?: string;
  kind: NodeKind;
  /** Centre position in viewBox units. */
  x: number;
  y: number;
  /** Width override (defaults to spec.nodeW). */
  w?: number;
  /** Shown in the hover/tap tooltip and the screen-reader list. */
  note?: string;
  /** Drawn faded + dashed (e.g. "internet" in the air-gapped variant). */
  muted?: boolean;
  /** Tried and switched off: drawn like `muted`, with an OFF tag. */
  off?: boolean;
  /** "Break it": what goes wrong when this stage fails, and the fix. */
  failure?: NodeFailure;
};

/**
 * Click a node to break it (diagrams whose nodes have `failure`).
 * `built`: the project already does the fix. `practice`: general best
 * practice. `off`: a stage that was tried and switched off.
 */
export type NodeFailure = {
  breaks: string;
  /** Optional example of the bad output a user would see. */
  sample?: string;
  fix: string;
  /** Shown instead of the "takes down N stages" count when nothing else goes dark. */
  spread?: string;
  status: "built" | "practice" | "off";
};

export type EdgeStyle = "sync" | "async" | "dashed";

export type DiagramEdge = {
  from: string;
  to: string;
  label?: string;
  style?: EdgeStyle;
  /** Human approval gate on this hop (drawn as a badge at the midpoint). */
  gate?: boolean;
  muted?: boolean;
  /** Supporting link (monitoring, cache, retry): a failure doesn't spread along it. */
  soft?: boolean;
};

export type DiagramStep = {
  title: string;
  body: string;
  /** Node ids, edge ids (`from->to`), lane ids (`lane:<id>`) or "rails". */
  highlight: string[];
};

/** Horizontal background band (swimlane / integration bus). */
export type DiagramLane = {
  id: string;
  label: string;
  sub?: string;
  y: number;
  h: number;
  tone?: "lane" | "bus";
};

/** Vertical "uplink" rails with packets flowing upward (e.g. a bus feeding lanes). */
export type DiagramRails = { xs: number[]; from: number; to: number };

export type DiagramSpec = {
  /** One-sentence summary for aria-label. */
  summary: string;
  nodes: DiagramNode[];
  edges: DiagramEdge[];
  steps: DiagramStep[];
  viewBox: string;
  nodeW?: number;
  nodeH?: number;
  lanes?: DiagramLane[];
  rails?: DiagramRails;
};

export const edgeId = (e: Pick<DiagramEdge, "from" | "to">) => `${e.from}->${e.to}`;
