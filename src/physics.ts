// The simulation that places the circles.
import {
  forceCollide, forceLink, forceManyBody, forceSimulation, forceX, forceY,
  type Simulation, type SimulationLinkDatum, type SimulationNodeDatum,
} from "d3-force";
import { useEffect, useMemo, useRef, useState } from "react";
import { KIND_LIST } from "./bom";
import { RADIUS, type Circle } from "./graph";

interface Body extends SimulationNodeDatum {
  id: string;
  type: Circle["type"];
  home: { x: number; y: number }; // where a type is drawn to
  x: number;
  y: number;
}

export interface Point { x: number; y: number }

const STRETCH = 1.7;  // the map is wider than tall, as screens are
const TYPE_DISTANCE = 165;
const FLATTEN = 0.06; // how strongly components are drawn to the middle height
const GAP = 10;      // between circles at rest
const TICKS = 300;   // enough to come to rest

function newBody(circle: Circle, bodies: Map<string, Body>, index: number): Body {
  const { id, type } = circle;
  if (circle.type === "bom") return { id, type, home: { x: 0, y: 0 }, x: 0, y: 0, fx: 0, fy: 0 };
  if (circle.type === "kind") {
    const angle = (KIND_LIST.indexOf(circle.kind) / KIND_LIST.length) * 2 * Math.PI - Math.PI / 2;
    const home = { x: STRETCH * TYPE_DISTANCE * Math.cos(angle), y: TYPE_DISTANCE * Math.sin(angle) };
    return { id, type, home, ...home };
  }
  // A component starts at its type, a little outwards, so it springs away from the BOM.
  const parent = bodies.get(circle.parent)!;
  const outwards = Math.atan2(parent.y, parent.x) + ((index * 0.618) % 1 - 0.5) * 2.4;
  return { id, type, home: { x: 0, y: 0 }, x: parent.x + 20 * Math.cos(outwards), y: parent.y + 20 * Math.sin(outwards) };
}

function newSimulation(): Simulation<Body, SimulationLinkDatum<Body>> {
  const pull = (b: Body) => b.type === "kind" ? 0.12 : 0;
  return forceSimulation<Body>()
    .alphaDecay(0.035)
    .velocityDecay(0.4)
    .force("push", forceManyBody<Body>().strength(b => b.type === "bom" ? -1600 : b.type === "kind" ? -700 : -260).distanceMax(700))
    .force("collide", forceCollide<Body>(b => RADIUS[b.type] + GAP / 2).strength(1).iterations(6))
    .force("x", forceX<Body>(b => b.home.x).strength(pull))
    .force("y", forceY<Body>(b => b.home.y).strength(b => b.type === "item" || b.type === "more" ? FLATTEN : pull(b)))
    .stop();
}

// usePhysics returns where each circle is now. onTick is called after every step.
export function usePhysics(circles: Circle[], onTick: (positions: Map<string, Point>) => void) {
  const simulation = useMemo(newSimulation, []);
  const bodies = useRef(new Map<string, Body>());
  const shape = useRef("");
  const tick = useRef(onTick);
  tick.current = onTick;

  const snapshot = () => new Map([...bodies.current].map(([id, b]) => [id, { x: b.x, y: b.y }]));

  // sync gives the simulation the circles of this render. Returns whether they changed.
  const sync = () => {
    const next = circles.map(c => c.id).join("\n");
    if (next === shape.current) return false;
    shape.current = next;
    const kept = new Map<string, Body>();
    circles.forEach((c, i) => kept.set(c.id, bodies.current.get(c.id) ?? newBody(c, kept, i)));
    bodies.current = kept;
    simulation.nodes([...kept.values()]);
    simulation.force("link", forceLink<Body, SimulationLinkDatum<Body>>(
      circles.flatMap(c => c.type === "bom" ? [] : [{ source: c.parent, target: c.id }]),
    ).id(b => b.id)
      .distance(l => (l.source as Body).type === "bom" ? Math.hypot((l.target as Body).home.x, (l.target as Body).home.y) : 125)
      .strength(l => (l.source as Body).type === "bom" ? 0.1 : 0.5));
    return true;
  };

  const [positions, setPositions] = useState(() => {
    sync();
    simulation.alpha(1).tick(TICKS);
    return snapshot();
  });

  const publish = () => {
    const now = snapshot();
    setPositions(now);
    tick.current(now);
  };

  useEffect(() => {
    simulation.on("tick", publish);
    return () => { simulation.on("tick", null).stop(); };
  }, [simulation]);

  useEffect(() => { if (sync()) simulation.alpha(0.9).restart(); }, [circles]);

  return {
    // A circle that just appeared has no position until the next step.
    positions,
    drag(id: string, to: Point) {
      const body = bodies.current.get(id);
      if (!body) return;
      body.fx = to.x;
      body.fy = to.y;
    },
    dragStart() { simulation.alphaTarget(0.25).restart(); },
    dragStop() { simulation.alphaTarget(0); },
    reset() {
      for (const b of bodies.current.values()) {
        b.fx = b.type === "bom" ? 0 : null;
        b.fy = b.type === "bom" ? 0 : null;
      }
      simulation.alpha(1).restart();
    },
  };
}
