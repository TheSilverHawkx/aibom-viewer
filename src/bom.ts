// Checks a CycloneDX BOM made by aibom and reads its components.

export const KINDS = {
  "rules": ["Rule file", "Rule files"],
  "mcp-local": ["Local MCP server", "Local MCP servers"],
  "mcp-remote": ["Remote MCP server", "Remote MCP servers"],
  "subagent": ["Subagent", "Subagents"],
  "hook": ["Hook", "Hooks"],
  "skill": ["Skill", "Skills"],
} as const;
export type Kind = keyof typeof KINDS;
// In map order, clockwise from the top.
export const KIND_LIST = Object.keys(KINDS) as Kind[];
export const isKind = (s: string | undefined): s is Kind => s !== undefined && Object.hasOwn(KINDS, s);

interface Property { name: string; value: string }

export interface RawItem {
  "bom-ref": string;
  name: string;
  description?: string;
  version?: string;
  purl?: string;
  endpoints?: string[];
  properties?: Property[];
  hashes?: { alg: string; content: string }[];
  components?: RawItem[];
  evidence?: { occurrences?: { location: string; line?: number }[] };
  licenses?: { expression?: string; license?: { id?: string; name?: string } }[];
  supplier?: { name?: string };
  provider?: { name?: string };
}

interface Vulnerability {
  id: string;
  ratings?: { severity?: string }[];
  affects?: { ref: string }[];
}

export interface Dependency { ref: string; dependsOn?: string[] }

export interface Bom {
  metadata: {
    tools: { components: { name: string; version?: string }[] };
    component: { name: string; version?: string; externalReferences?: { url: string; comment?: string }[] };
  };
  components?: RawItem[];
  services?: RawItem[];
  dependencies?: Dependency[];
  vulnerabilities?: Vulnerability[];
}

export interface Place { path: string; line?: number; settings: string[] }

export interface Item {
  ref: string;
  name: string;
  kind: Kind | "file";
  raw: RawItem;
  places: Place[];
  enrichment: string[];
}
export type Component = Item & { kind: Kind };

export interface Model {
  bom: Bom;
  items: Map<string, Item>; // by bom-ref, config files included
  components: Component[];
}

// One aitrace:config record: how a config file declares a component.
interface ConfigRecord {
  ref: string;
  lines?: number[];
  command?: string;
  args?: string[];
  transport?: string;
  enabled?: boolean;
}

export class BadBom extends Error {}

export const values = (raw: RawItem, name: string) => (raw.properties ?? []).filter(p => p.name === name).map(p => p.value);
export const kindOf = (raw: RawItem) => {
  const kind = values(raw, "aitrace:component-kind")[0] as string | undefined;
  return kind === "mcp-server" ? "mcp-local" : kind;
};
export const placeText = (path: string, line?: number) => line ? `${path}:${line}` : path;

export function parse(text: string): Model {
  let doc;
  try { doc = JSON.parse(text); } catch { throw new BadBom("Not a JSON file."); }
  if (doc?.bomFormat !== "CycloneDX" || doc.specVersion !== "1.7") throw new BadBom("Not a CycloneDX 1.7 BOM.");
  try {
    if (!doc.metadata?.tools?.components?.some((t: { name: string }) => t.name === "aitrace")) throw new BadBom("Not made by aibom.");
    return read(doc);
  } catch (e) {
    if (e instanceof BadBom) throw e;
    throw new BadBom("The BOM is damaged and could not be read.");
  }
}

function read(bom: Bom): Model {
  const items = new Map<string, Item>();
  const records: (ConfigRecord & { path: string })[] = [];
  const add = (raw: RawItem, kind: string | undefined, places: Place[]) => {
    if (kind !== "file" && !isKind(kind)) throw new BadBom(`Unknown component kind: ${kind}`);
    items.set(raw["bom-ref"], {
      ref: raw["bom-ref"], name: raw.name.toString(), kind, raw, places,
      enrichment: enrichment(raw, bom.vulnerabilities ?? []),
    });
  };
  for (const c of bom.components ?? []) {
    add(c, kindOf(c), (c.evidence?.occurrences ?? []).map(o => ({ path: o.location, line: o.line, settings: [] })));
    for (const v of values(c, "aitrace:config")) records.push({ ...JSON.parse(v), path: c.name });
  }
  for (const s of bom.services ?? []) add(s, "mcp-remote", []);

  for (const r of records) {
    const { kind, places } = items.get(r.ref)!;
    const lines: (number | undefined)[] = r.lines?.length ? r.lines : [undefined];
    // A service has no evidence: the records are its locations.
    if (kind === "mcp-remote") places.push(...lines.map(line => ({ path: r.path, line, settings: [] })));
    for (const p of places) if (p.path === r.path && lines.includes(p.line)) p.settings = settings(r);
  }
  return { bom, items, components: [...items.values()].filter((i): i is Component => i.kind !== "file") };
}

function settings(r: ConfigRecord): string[] {
  const list = [];
  if (r.command) list.push(`command: ${[r.command, ...(r.args ?? [])].join(" ")}`);
  if (r.transport) list.push(`transport: ${r.transport}`);
  if (r.enabled === false) list.push("disabled");
  return list;
}

function enrichment(raw: RawItem, vulnerabilities: Vulnerability[]): string[] {
  const list = [];
  if (raw.version) list.push(`version: ${raw.version}`);
  for (const l of raw.licenses ?? []) list.push(`license: ${l.expression ?? l.license?.id ?? l.license?.name}`);
  const supplier = raw.supplier?.name ?? raw.provider?.name;
  if (supplier) list.push(`supplier: ${supplier}`);
  for (const v of vulnerabilities) {
    if (!v.affects?.some(a => a.ref === raw["bom-ref"])) continue;
    const severity = v.ratings?.[0]?.severity;
    list.push(`vulnerability: ${v.id}${severity ? ` (${severity})` : ""}`);
  }
  return list;
}

export const matches = (item: Item, query: string) =>
  [item.name, ...item.places.map(p => placeText(p.path, p.line))].some(s => s.toLowerCase().includes(query));
