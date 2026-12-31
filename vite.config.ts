import { defineConfig } from "vite";
import preact from "@preact/preset-vite";
import { texts } from "./scripts/vite-texts.mjs";

export default defineConfig({
  root: "src/web",
  plugins: [preact(), texts()],
  build: {
    outDir: "../../dist/web",
    emptyOutDir: true,
    // WeChat's in-app browser lags behind current Chrome.
    target: "es2019",
    // Which file each page's code ended up in: the Worker names a page's own files in the page it
    // sends, so the browser fetches them along with the main script (src/worker/boot.ts).
    manifest: "chunks.json",
  },
});
