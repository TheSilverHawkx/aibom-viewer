import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

// Blocks every request, so an opened BOM cannot leave the browser. Build only: the dev server needs a connection.
const policy: Plugin = {
  name: "content-security-policy",
  apply: "build",
  transformIndexHtml: () => [{
    tag: "meta",
    injectTo: "head-prepend",
    attrs: {
      "http-equiv": "Content-Security-Policy",
      content: "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'",
    },
  }],
};

export default defineConfig({
  root: "src",
  plugins: [react(), policy, viteSingleFile()],
  build: { outDir: "..", emptyOutDir: false, license: { fileName: "licenses.md" } },
});
