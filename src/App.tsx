import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BadBom, parse, type Component, type Kind, type Model } from "./bom";
import demo from "./demo.json?raw";
import { Details } from "./Details";
import { beyondFirst, circles, itemId, type Circle } from "./graph";
import { MapView } from "./MapView";
import { TreeView } from "./TreeView";

const TABS = { map: "Map", tree: "Tree" } as const;
type Tab = keyof typeof TABS;

const without = <T,>(set: ReadonlySet<T>, value: T) => new Set([...set].filter(v => v !== value));

export function App() {
  const [{ model, id }, setLoaded] = useState<{ model: Model; id: number }>(() => ({ model: parse(demo), id: 0 }));
  const [error, setError] = useState("");
  const [dropping, setDropping] = useState(false);

  const open = async (file: File | undefined) => {
    if (!file) return;
    const text = await file.text();
    try {
      const next = parse(text);
      setLoaded(old => ({ model: next, id: old.id + 1 }));
      setError("");
    } catch (e) {
      if (!(e instanceof BadBom)) throw e;
      setError(e.message);
    }
  };

  return (
    <div className={dropping ? "page dropping" : "page"}
      onDragOver={e => { e.preventDefault(); setDropping(true); }}
      onDragLeave={e => { if (!e.relatedTarget) setDropping(false); }}
      onDrop={e => { e.preventDefault(); setDropping(false); open(e.dataTransfer.files[0]); }}>
      {/* The key starts every BOM from a clean view. */}
      <Viewer key={id} model={model} error={error} onOpen={open} />
    </div>
  );
}

function Viewer({ model, error, onOpen }: { model: Model; error: string; onOpen: (file: File | undefined) => void }) {
  const [tab, setTab] = useState<Tab>("map");
  const [selected, setSelected] = useState<Component | Kind | null>(null);
  const [openKinds, setOpenKinds] = useState<ReadonlySet<Kind>>(new Set());
  const [fullKinds, setFullKinds] = useState<ReadonlySet<Kind>>(new Set());
  const [search, setSearch] = useState("");
  const query = search.trim().toLowerCase();
  const tabs = useRef<HTMLDivElement>(null);

  const shown = useMemo(() => circles(model, { open: openKinds, full: fullKinds, query }), [model, openKinds, fullKinds, query]);

  const select = useCallback((item: Component) => {
    setSelected(item);
    setOpenKinds(old => new Set([...old, item.kind]));
    if (beyondFirst(model, item, query)) setFullKinds(old => new Set([...old, item.kind]));
  }, [model, query]);

  const press = useCallback((circle: Circle) => {
    switch (circle.type) {
      case "bom": return setSelected(null);
      case "item": return setSelected(circle.item);
      case "more": return setFullKinds(old => new Set([...old, circle.kind]));
      case "kind":
        setSelected(circle.kind);
        if (query) return; // a search decides which types are open
        setOpenKinds(old => circle.open ? without(old, circle.kind) : new Set([...old, circle.kind]));
        if (circle.open) setFullKinds(old => without(old, circle.kind));
    }
  }, [query]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !(e.target instanceof HTMLInputElement)) setSelected(null);
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, []);

  const { name, version } = model.bom.metadata.component;
  return <>
    <header>
      <div className="title">
        <h1>{name}</h1>
        <div className="mono muted">{version && `commit ${version}`}</div>
      </div>
      <input type="search" placeholder="Search by name or path" aria-label="Search by name or path"
        value={search} onChange={e => setSearch(e.target.value)} />
      <label className="file">Open a BOM file
        <input type="file" accept=".json,application/json" onChange={e => { onOpen(e.target.files?.[0]); e.target.value = ""; }} />
      </label>
      {error && <p className="error" role="alert">{error}</p>}
      <div role="tablist" aria-label="View" ref={tabs} onKeyDown={e => {
        if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
        const other = tab === "map" ? "tree" : "map";
        setTab(other);
        tabs.current?.querySelector<HTMLElement>(`#tab-${other}`)?.focus();
      }}>
        {(Object.keys(TABS) as Tab[]).map(t =>
          <button key={t} role="tab" id={`tab-${t}`} aria-controls={`panel-${t}`} aria-selected={t === tab} tabIndex={t === tab ? 0 : -1}
            onClick={() => setTab(t)}>{TABS[t]}</button>)}
      </div>
    </header>
    <div role="tabpanel" id="panel-map" aria-labelledby="tab-map" hidden={tab !== "map"}>
      <Details model={model} selected={selected} query={query} onSelect={select} />
      <MapView circles={shown} searching={query !== ""} onPress={press}
        selected={selected === null ? "bom" : typeof selected === "string" ? selected : itemId(selected)} />
    </div>
    <div role="tabpanel" id="panel-tree" className="mono" aria-labelledby="tab-tree" hidden={tab !== "tree"}>
      <TreeView model={model} query={query} />
    </div>
  </>;
}
