// Which circles the map shows.
import { KIND_LIST, matches, type Component, type Kind, type Model } from "./bom";

const FIRST = 12; // components an open type shows before "+N more"

export interface Shown {
  open: ReadonlySet<Kind>; // types that show their components
  full: ReadonlySet<Kind>; // open types whose "+N more" was used
  query: string;           // lower case, "" = no search
}

export type Circle =
  | { id: "bom"; type: "bom"; name: string }
  | { id: Kind; type: "kind"; kind: Kind; parent: "bom"; matched: number; total: number; open: boolean }
  | { id: string; type: "item"; kind: Kind; parent: Kind; item: Component }
  | { id: string; type: "more"; kind: Kind; parent: Kind; count: number };

export const RADIUS = { bom: 58, kind: 48, item: 42, more: 42 };

export const itemId = (item: Component) => `item:${item.ref}`;

export const matching = (model: Model, kind: Kind, query: string) =>
  model.components.filter(c => c.kind === kind && matches(c, query));

export const beyondFirst = (model: Model, item: Component, query: string) =>
  matching(model, item.kind, query).indexOf(item) >= FIRST;

export function circles(model: Model, { open, full, query }: Shown): Circle[] {
  const list: Circle[] = [{ id: "bom", type: "bom", name: model.bom.metadata.component.name }];
  for (const kind of KIND_LIST) {
    const found = matching(model, kind, query);
    const total = model.components.filter(c => c.kind === kind).length;
    const isOpen = query ? found.length > 0 : open.has(kind);
    list.push({ id: kind, type: "kind", kind, parent: "bom", matched: found.length, total, open: isOpen });
    if (!isOpen) continue;
    const shown = full.has(kind) ? found : found.slice(0, FIRST);
    for (const item of shown) list.push({ id: itemId(item), type: "item", kind, parent: kind, item });
    if (shown.length < found.length) {
      list.push({ id: `more:${kind}`, type: "more", kind, parent: kind, count: found.length - shown.length });
    }
  }
  return list;
}
