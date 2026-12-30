import {
  Background, ControlButton, Controls, Handle, ReactFlow, ReactFlowProvider, getViewportForBounds, useInternalNode, useReactFlow,
  Position, type Edge, type EdgeProps, type Node, type NodeProps,
} from "@xyflow/react";
import { memo, useCallback, useEffect, useMemo, useRef } from "react";
import { KINDS, placeText } from "./bom";
import { RADIUS, type Circle } from "./graph";
import { usePhysics, type Point } from "./physics";

type CircleNode = Node<{ circle: Circle; selected: boolean; searching: boolean; onPress: (circle: Circle) => void }, "circle">;

const MIN_ZOOM = 0.1, MAX_ZOOM = 3, MAX_FIT = 1.25, PADDING = 28;

function circleLabel(circle: Circle, searching: boolean) {
  switch (circle.type) {
    case "bom": return <span>{circle.name.split("/").pop()}</span>;
    case "more": return `+${circle.count} more`;
    case "kind": return <>
      <span>{KINDS[circle.kind][1].replace(" servers", "")}</span>
      <b>{searching ? `${circle.matched} of ${circle.total}` : circle.total}</b>
    </>;
    case "item": return <span>{circle.kind === "rules" ? circle.item.name.split("/").pop() : circle.item.name}</span>;
  }
}

function tooltip(circle: Circle) {
  if (circle.type === "bom") return circle.name;
  if (circle.type === "item") return [circle.item.name, ...circle.item.places.map(p => placeText(p.path, p.line))].join("\n");
}

const CircleButton = memo(function CircleButton({ data }: Pick<NodeProps<CircleNode>, "data">) {
  const { circle, selected, searching, onPress } = data;
  const flow = useReactFlow();
  const button = useRef<HTMLButtonElement>(null);

  // Tab can reach a circle outside the view.
  const reveal = () => {
    if (!button.current?.matches(":focus-visible")) return;
    // Not measured on the page: the browser may have scrolled the map to the circle, which React Flow undoes.
    const map = button.current.closest(".react-flow")!;
    const { x, y } = flow.getInternalNode(circle.id)!.position, view = flow.getViewport();
    const r = RADIUS[circle.type] * view.zoom, left = view.x + x * view.zoom, top = view.y + y * view.zoom;
    if (left >= r && left + r <= map.clientWidth && top >= r && top + r <= map.clientHeight) return;
    flow.setCenter(x, y, { zoom: view.zoom, duration: 250 });
  };

  const classes = ["circle", circle.type];
  if (circle.type === "kind" && !circle.matched) classes.push("empty");
  return (
    <button
      ref={button}
      className={classes.join(" ")}
      style={{ "--kind": circle.type === "bom" ? "var(--text)" : `var(--${circle.kind})` } as React.CSSProperties}
      title={tooltip(circle)}
      aria-pressed={circle.type === "more" ? undefined : selected}
      aria-expanded={circle.type === "kind" ? circle.open : undefined}
      onClick={() => onPress(circle)}
      onFocus={reveal}
    >
      {circleLabel(circle, searching)}
    </button>
  );
});

// Only the button depends on the data, so moving a circle does not draw it again.
// React Flow draws an arrow only between handles. Arrow finds the rims itself, so they stay invisible.
const CircleView = ({ data }: NodeProps<CircleNode>) => <>
  <CircleButton data={data} />
  <Handle type="source" position={Position.Top} isConnectable={false} />
  <Handle type="target" position={Position.Top} isConnectable={false} />
</>;

// Arrow is a slightly bent line from the rim of one circle to the rim of another.
function Arrow({ source, target }: EdgeProps) {
  const from = useInternalNode<CircleNode>(source), to = useInternalNode<CircleNode>(target);
  if (!from || !to) return null;
  const a = from.position, b = to.position;
  const bend = { x: (a.x + b.x) / 2 - (b.y - a.y) * 0.12, y: (a.y + b.y) / 2 + (b.x - a.x) * 0.12 };
  const rim = (center: Point, radius: number) => {
    const length = Math.hypot(bend.x - center.x, bend.y - center.y) || 1;
    return `${center.x + (bend.x - center.x) / length * radius} ${center.y + (bend.y - center.y) / length * radius}`;
  };
  return <path
    className="arrow" markerEnd="url(#arrowhead)"
    d={`M${rim(a, RADIUS[from.data.circle.type])} Q${bend.x} ${bend.y} ${rim(b, RADIUS[to.data.circle.type] + 2)}`}
  />;
}

const nodeTypes = { circle: CircleView };
const edgeTypes = { arrow: Arrow };

interface Props {
  circles: Circle[];
  selected: string;
  searching: boolean;
  onPress: (circle: Circle) => void;
}

function Map_({ circles, selected, searching, onPress }: Props) {
  const flow = useReactFlow();
  const pane = useRef<HTMLDivElement>(null);
  const following = useRef(true); // the view keeps all circles visible until the user moves it
  const types = useRef(new Map<string, Circle["type"]>());
  types.current = new Map(circles.map(c => [c.id, c.type]));

  const fitted = useCallback((positions: Map<string, Point>) => {
    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
    for (const [id, p] of positions) {
      const r = RADIUS[types.current.get(id) ?? "item"];
      left = Math.min(left, p.x - r); right = Math.max(right, p.x + r);
      top = Math.min(top, p.y - r); bottom = Math.max(bottom, p.y + r);
    }
    const { clientWidth, clientHeight } = pane.current!;
    return getViewportForBounds({ x: left, y: top, width: right - left, height: bottom - top },
      clientWidth, clientHeight, MIN_ZOOM, MAX_FIT, `${PADDING}px`);
  }, []);

  const physics = usePhysics(circles, positions => {
    if (!following.current || !pane.current?.clientWidth) return;
    const now = flow.getViewport(), goal = fitted(positions);
    const step = (a: number, b: number) => a + (b - a) * 0.15;
    flow.setViewport({ x: step(now.x, goal.x), y: step(now.y, goal.y), zoom: step(now.zoom, goal.zoom) });
  });
  const latest = useRef(physics.positions);
  latest.current = physics.positions;

  const fit = (duration: number) => {
    following.current = true;
    if (pane.current?.clientWidth) flow.setViewport(fitted(latest.current), { duration });
  };

  // Circles that come or go bring the view back to all of them.
  const shape = circles.map(c => c.id).join("\n");
  useEffect(() => { following.current = true; }, [shape]);
  useEffect(() => {
    const observer = new ResizeObserver(() => { if (following.current) fit(0); });
    observer.observe(pane.current!);
    return () => observer.disconnect();
  }, []);

  const data = useMemo(() => new Map(circles.map(circle =>
    [circle.id, { circle, selected: circle.id === selected, searching, onPress }])), [circles, selected, searching, onPress]);

  const nodes = circles.flatMap((circle): CircleNode[] => {
    const position = physics.positions.get(circle.id);
    if (!position) return [];
    const r = RADIUS[circle.type], size = { width: 2 * r, height: 2 * r };
    return [{ id: circle.id, type: "circle", position, data: data.get(circle.id)!, ...size, measured: size }];
  });
  const edges = useMemo(() => circles.flatMap((c): Edge[] =>
    c.type === "bom" ? [] : [{ id: `to ${c.id}`, source: c.parent, target: c.id, type: "arrow" }]), [circles]);

  return (
    <div className="map" ref={pane}>
      <svg width="0" height="0" aria-hidden="true" style={{ position: "absolute" }}>
        <defs>
          <marker id="arrowhead" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">
            <path d="M0 0L10 5L0 10z" />
          </marker>
        </defs>
      </svg>
      <ReactFlow
        nodes={nodes} edges={edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes}
        nodeOrigin={[0.5, 0.5]} minZoom={MIN_ZOOM} maxZoom={MAX_ZOOM}
        nodesConnectable={false} nodesFocusable={false} edgesFocusable={false} elementsSelectable={false}
        zoomOnDoubleClick={false} deleteKeyCode={null} nodeDragThreshold={4}
        onMoveStart={event => { if (event) following.current = false; }}
        onNodeDragStart={() => { following.current = false; physics.dragStart(); }}
        onNodeDrag={(_, node) => physics.drag(node.id, node.position)}
        onNodeDragStop={() => physics.dragStop()}
      >
        <Background gap={24} />
        <Controls showInteractive={false} showFitView={false} position="bottom-right"
          onZoomIn={() => { following.current = false; }} onZoomOut={() => { following.current = false; }}>
          <ControlButton onClick={() => fit(300)} title="Fit to screen" aria-label="Fit to screen">
            <svg viewBox="0 0 16 16"><path d="M1 6V1h5M10 1h5v5M15 10v5h-5M6 15H1v-5" fill="none" stroke="currentColor" strokeWidth="2" /></svg>
          </ControlButton>
          <ControlButton onClick={() => { following.current = true; physics.reset(); }} title="Reset layout" aria-label="Reset layout">
            <svg viewBox="0 0 16 16"><path d="M13.5 8a5.5 5.5 0 1 1-1.6-3.9M12.5 1v3.5H9" fill="none" stroke="currentColor" strokeWidth="2" /></svg>
          </ControlButton>
        </Controls>
      </ReactFlow>
    </div>
  );
}

export const MapView = (props: Props) => <ReactFlowProvider><Map_ {...props} /></ReactFlowProvider>;
