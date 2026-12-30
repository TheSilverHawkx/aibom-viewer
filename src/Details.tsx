import type { CSSProperties, ReactNode } from "react";
import { KINDS, placeText, values, type Component, type Kind, type Model } from "./bom";
import { matching } from "./graph";

const SHOWN_ELSEWHERE = ["aitrace:component-kind", "aitrace:agent:client"];

function Section({ title, rows }: { title: string; rows: ReactNode[] }) {
  if (!rows.length) return null;
  return <>
    <h3>{title}</h3>
    <ul>{rows.map((row, i) => <li key={i} className="mono">{row}</li>)}</ul>
  </>;
}

function BomDetails({ model }: { model: Model }) {
  const { component, tools } = model.bom.metadata;
  const tool = tools.components.find(t => t.name === "aitrace")!;
  return <>
    <h2>{component.name}</h2>
    <p className="muted">Scanned repository</p>
    {!model.components.length && <p>No AI components found</p>}
    <Section title="Commit" rows={component.version ? [component.version] : []} />
    <Section title="Remotes" rows={(component.externalReferences ?? []).map(r => r.comment ? `${r.comment}: ${r.url}` : r.url)} />
    <Section title="Scanner" rows={[`${tool.name} ${tool.version ?? ""}`]} />
    <p className="muted">Click a type on the map to open it.</p>
  </>;
}

function KindDetails({ model, kind, query, onSelect }: { model: Model; kind: Kind; query: string; onSelect: (c: Component) => void }) {
  const items = matching(model, kind, query);
  return <>
    <h2>{KINDS[kind][1]}</h2>
    <p className="muted">{items.length ? `${items.length} in this BOM${query ? " match the search" : ""}` : "None found"}</p>
    <Section title="Components" rows={items.map(item => <button className="link" onClick={() => onSelect(item)}>{item.name}</button>)} />
  </>;
}

function ComponentDetails({ item: { name, kind, raw, places, enrichment } }: { item: Component }) {
  const rest = (raw.properties ?? []).filter(p => !SHOWN_ELSEWHERE.includes(p.name));
  return <>
    <h2>{name}</h2>
    <p className="muted">{KINDS[kind][0]}</p>
    {raw.description && <p>{raw.description}</p>}
    <Section title="Locations" rows={places.map(p => <>
      {placeText(p.path, p.line)}
      {p.settings.map(s => <div key={s} className="muted">{s}</div>)}
    </>)} />
    <Section title="Package" rows={raw.purl ? [raw.purl] : []} />
    <Section title="Endpoints" rows={raw.endpoints ?? []} />
    <Section title="Enrichment" rows={enrichment} />
    <Section title="Clients" rows={values(raw, "aitrace:agent:client")} />
    <Section title="Skill files" rows={(raw.components ?? []).map(c => c.name)} />
    <Section title="SHA-256" rows={(raw.hashes ?? []).map(h => h.content)} />
    <Section title="Properties" rows={rest.map(p => `${p.name.replace("aitrace:", "")}: ${p.value}`)} />
  </>;
}

interface Props {
  model: Model;
  selected: Component | Kind | null; // null = the BOM
  query: string;
  onSelect: (c: Component) => void;
}

export function Details({ model, selected, query, onSelect }: Props) {
  const kind = typeof selected === "string" ? selected : selected?.kind;
  // The key makes a new selection start at the top of the panel.
  return (
    <aside key={typeof selected === "string" ? selected : selected?.ref} className="details" aria-label="Details"
      style={{ "--kind": kind ? `var(--${kind})` : "var(--text)" } as CSSProperties}>
      {selected === null ? <BomDetails model={model} />
        : typeof selected === "string" ? <KindDetails {...{ model, query, onSelect }} kind={selected} />
          : <ComponentDetails item={selected} />}
    </aside>
  );
}
