// A stand-in for React Flow's components and hooks, for the map tests. jsdom
// lays nothing out, so the real canvas renders no node it can't measure and
// no gesture can be simulated. This one renders every node and edge through
// the board's own `nodeTypes` and `edgeTypes`, and keeps the props the board
// gave `ReactFlow`, so a test can call its handlers (a drag stop, a
// connection, a deletion) the way React Flow would.
//
// Use: vi.mock('@xyflow/react', async (original) => ({ ...(await original()), ...xyflowMock }))
import { useEffect, type ComponentType, type CSSProperties, type ReactNode } from 'react';

interface FakeNode {
  id: string;
  type: string;
  data: unknown;
  selected?: boolean;
  measured?: { width?: number; height?: number };
}

interface FakeEdge {
  id: string;
  type: string;
  source: string;
  target: string;
  data: unknown;
  markerEnd?: unknown;
  markerStart?: unknown;
}

/** What the test controls and reads. */
export const flow = {
  /** The props the board last passed to `ReactFlow`. */
  props: {} as Record<string, unknown> & { nodes: FakeNode[]; edges: FakeEdge[] },
  /** What `useInternalNode` answers per node id; absent ids get a 100x50 box at the origin. Also the nodes of `useNodesStore`. */
  internal: {} as Record<string, unknown>,
  /** Measured sizes `useReactFlow().getNode` reports. */
  measured: {} as Record<string, { width?: number; height?: number }>,
  /** Whether an arrow is being drawn (`useConnection`). */
  connecting: false,
  /** The zoom of the view (`useViewportStore`'s `transform[2]`). */
  zoom: 1,
  /** How many times a resize control was set up, which loses a finger's resize going on. */
  resizersSetUp: 0,
  /** Whether every node is measured (`useNodesInitialized`). */
  initialized: true,
  /** The padding of every fit the board asked for (`useReactFlow().fitView`), in order. */
  fits: [] as unknown[],
  /** Where the view is (`useReactFlow().getViewport`); a fit leaves it alone. */
  viewport: { x: 0, y: 0, zoom: 1 },
  /** The box around all the nodes (`useReactFlow().getNodesBounds`). */
  bounds: { x: 0, y: 0, width: 1400, height: 720 },
  reset() {
    this.props = { nodes: [], edges: [] };
    this.internal = {};
    this.measured = {};
    this.connecting = false;
    this.zoom = 1;
    this.resizersSetUp = 0;
    this.initialized = true;
    this.fits = [];
    this.viewport = { x: 0, y: 0, zoom: 1 };
    this.bounds = { x: 0, y: 0, width: 1400, height: 720 };
  },
};

// eslint-disable-next-line react/only-export-components
function ReactFlow(props: {
  nodes: FakeNode[];
  edges: FakeEdge[];
  nodeTypes: Record<string, ComponentType<Record<string, unknown>>>;
  edgeTypes: Record<string, ComponentType<Record<string, unknown>>>;
  children?: ReactNode;
}) {
  // A test double: it hands the props to the test on purpose.
  // oxlint-disable-next-line react/immutability
  flow.props = props as typeof flow.props;
  return (
    <div data-testid="flow">
      {props.nodes.map((node) => {
        const Node = props.nodeTypes[node.type];
        return (
          <div key={node.id} data-testid={`node-${node.id}`}>
            <Node id={node.id} data={node.data} selected={Boolean(node.selected)} />
          </div>
        );
      })}
      {props.edges.map((edge) => {
        const Edge = props.edgeTypes[edge.type];
        return (
          <div key={edge.id} data-testid={`edge-${edge.id}`}>
            <Edge {...edge} />
          </div>
        );
      })}
      {props.children}
    </div>
  );
}

export const xyflowMock = {
  ReactFlow,
  ReactFlowProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
  Background: () => null,
  // The zoom controls, of which only the "fit view" one can be pressed.
  Controls: ({ onFitView }: { onFitView?: () => void }) => (
    <div className="react-flow__controls" data-testid="fit-view" onClick={onFitView} />
  ),
  Panel: ({ children, ...rest }: { children: ReactNode; 'data-fit'?: string }) => (
    <div data-fit={rest['data-fit']}>{children}</div>
  ),
  ViewportPortal: ({ children }: { children: ReactNode }) => <div data-testid="viewport-portal">{children}</div>,
  Handle: ({ type, style }: { type: string; style?: CSSProperties }) => (
    <div data-handle={type} style={style} />
  ),
  // One side line or corner handle of a node's resizer: pressing it starts a resize, a click ends it.
  // React Flow sets it up again for every new handler, and so does this one.
  NodeResizeControl: function NodeResizeControl({
    nodeId,
    position,
    variant = 'handle',
    style,
    children,
    onResizeStart,
    onResizeEnd,
  }: {
    nodeId?: string;
    position: string;
    variant?: string;
    style?: CSSProperties;
    children?: ReactNode;
    onResizeStart: () => void;
    onResizeEnd: (event: unknown, frame: { x: number; y: number; width: number; height: number }) => void;
  }) {
    useEffect(() => {
      flow.resizersSetUp += 1;
    }, [onResizeStart, onResizeEnd]);
    return (
    <div
      data-resize={`${variant}-${position}`}
      data-resizes={nodeId}
      style={style}
      onPointerDown={onResizeStart}
      onClick={() => onResizeEnd(null, { x: 5, y: 6, width: 400, height: 300 })}
    >
      {children}
    </div>
    );
  },
  BaseEdge: ({
    id,
    path,
    style,
    interactionWidth,
  }: {
    id: string;
    path: string;
    style: { strokeDasharray?: string };
    interactionWidth?: number;
  }) => (
    <svg>
      <path
        data-testid={`path-${id}`}
        d={path}
        strokeDasharray={style.strokeDasharray}
        data-interaction-width={interactionWidth}
      />
    </svg>
  ),
  EdgeLabelRenderer: ({ children }: { children: ReactNode }) => <>{children}</>,
  useInternalNode: (id: string) =>
    id in flow.internal
      ? flow.internal[id] && { id, ...(flow.internal[id] as object) }
      : { internals: { positionAbsolute: { x: 0, y: 0 } }, measured: { width: 100, height: 50 } },
  useConnection: (select: (connection: { inProgress: boolean }) => unknown) =>
    select({ inProgress: flow.connecting }),
  // The cards and groups a test placed (`flow.internal`), in that order, as React Flow's own lookup.
  useNodesStore: (select: (state: { nodeLookup: Map<string, unknown> }) => unknown) =>
    select({
      nodeLookup: new Map(
        Object.entries(flow.internal).flatMap(([id, node]) => (node ? [[id, { id, ...(node as object) }] as const] : [])),
      ),
    }),
  useViewportStore: (select: (state: { transform: [number, number, number] }) => unknown) =>
    select({ transform: [0, 0, flow.zoom] }),
  useNodesInitialized: () => flow.initialized,
  useReactFlow: () => ({
    fitView: (options: { padding: unknown }) => {
      flow.fits.push(options.padding);
      return Promise.resolve(true);
    },
    getViewport: () => flow.viewport,
    getNodes: () => flow.props.nodes,
    getNodesBounds: () => flow.bounds,
    screenToFlowPosition: (point: { x: number; y: number }) => point,
    flowToScreenPosition: (point: { x: number; y: number }) => point,
    getNode: (id: string) => (id in flow.measured ? { measured: flow.measured[id] } : undefined),
    getInternalNode: (id: string) =>
      id in flow.internal
        ? flow.internal[id]
        : { internals: { positionAbsolute: { x: 0, y: 0 } }, measured: { width: 100, height: 50 } },
  }),
};
