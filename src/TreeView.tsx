import { useState, type CSSProperties, type ReactNode } from "react";
import { KINDS, isKind, kindOf, matches, placeText, type Dependency, type Model, type RawItem } from "./bom";

const OTHER_KINDS: Record<string, string> = { "file": "Config file", "skill-file": "Skill file" };

const Leaf = ({ name, value }: { name: string; value: unknown }) =>
  <div className="leaf"><span className="muted">{name}: </span>{String(value)}</div>;

// Branch draws its content when it is first opened, so a large BOM stays quick.
function Branch({ label, content, opened = false, forced = false }: { label: ReactNode; content: () => ReactNode; opened?: boolean; forced?: boolean }) {
  const [open, setOpen] = useState(opened);
  const shown = open || forced;
  return (
    <details open={shown}>
      <summary onClick={e => { e.preventDefault(); setOpen(!open); }}>{label}</summary>
      {shown && <div>{content()}</div>}
    </details>
  );
}

function Value({ name, value }: { name: string; value: unknown }) {
  if (Array.isArray(value)) {
    return <Branch label={`${name} (${value.length})`} content={() => value.map((v, i) => <ListItem key={i} list={name} value={v} index={i} />)} />;
  }
  if (value && typeof value === "object") return <Branch label={name} content={() => <Fields of={value} />} />;
  return <Leaf name={name} value={value} />;
}

const Fields = ({ of }: { of: object }) => Object.entries(of).map(([k, v]) => <Value key={k} name={k} value={v} />);

function ListItem({ list, value, index }: { list: string; value: any; index: number }) {
  if (!value || typeof value !== "object") return <div className="leaf">{String(value)}</div>;
  if (list === "properties") return <Leaf name={value.name} value={value.value} />;
  if (list === "hashes") return <Leaf name={value.alg} value={value.content} />;
  const label = value.ref ?? (value.location && placeText(value.location, value.line)) ?? value.url ?? value.name ?? index + 1;
  const kind = list === "services" ? "mcp-remote" : kindOf(value);
  const kindName = isKind(kind) ? KINDS[kind][0] : kind && OTHER_KINDS[kind];
  return <Branch content={() => <Fields of={value} />} label={<>
    {String(label)}
    {kindName && <span className="kind" style={{ "--kind": isKind(kind) ? `var(--${kind})` : "var(--muted)" } as CSSProperties}> · {kindName}</span>}
  </>} />;
}

export function TreeView({ model, query }: { model: Model; query: string }) {
  const item = (raw: RawItem) => matches(model.items.get(raw["bom-ref"])!, query);
  const filters: Record<string, (v: any) => boolean> = {
    components: item,
    services: item,
    dependencies: (d: Dependency) => [d.ref, ...(d.dependsOn ?? [])].some(s => s.toLowerCase().includes(query)),
  };
  return Object.entries(model.bom).map(([name, value]) => {
    const filter = filters[name];
    if (!filter) return <Value key={name} name={name} value={value} />;
    const found = (value as unknown[]).filter(filter).length, total = value.length;
    return <Branch key={name} opened={name === "components"} forced={query !== "" && found > 0}
      label={`${name} (${query ? `${found} of ${total}` : total})`}
      content={() => (value as unknown[]).map((v, i) =>
        // Hidden, not removed, so a row opened before the search is still open after it.
        <div key={i} hidden={!filter(v)}><ListItem list={name} value={v} index={i} /></div>)} />;
  });
}
