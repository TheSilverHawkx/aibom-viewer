# AI-BOM viewer

A web page that shows a CycloneDX 1.7 AI-BOM made by `aibom`:

- **Map:** the AI components by type. Click a type to open it, and a component to see its details, with its file and line.
- **Tree:** the BOM itself, section by section.

1. Make a BOM: `aibom scan -o bom.json ./repo`
2. Open `index.html` in a browser.
3. Choose `bom.json`, or drop it on the page.

The file is read in the browser and is never uploaded. The page also works offline, from disk.

The page opens on a demo BOM: [awslabs/aidlc-workflows](https://github.com/awslabs/aidlc-workflows) at commit `a7a6aa8`, scanned with `aibom` v0.1.0 (`src/demo.json`).

## Develop

`index.html` is built from `src/` with React, [React Flow](https://reactflow.dev) and d3-force. Do not edit it by hand. It needs Node 22.12 or newer:

```sh
npm ci
npm run dev     # development server
npm run build   # writes index.html and licenses.md; commit both
```

The licenses of the libraries inside `index.html` are in [licenses.md](licenses.md).
