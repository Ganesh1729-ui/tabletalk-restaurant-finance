import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { readFileSync } from "node:fs";
export default defineConfig({
  plugins: [
    react(),
    {
      name: "project-documentation",
      generateBundle() {
        this.emitFile({
          type: "asset",
          fileName: "documentation.md",
          source: readFileSync("DOCUMENTATION.md", "utf8"),
        });
      },
      configureServer(server) {
        server.middlewares.use("/documentation.md", (_req, res) => {
          res.setHeader("Content-Type", "text/markdown; charset=utf-8");
          res.end(readFileSync("DOCUMENTATION.md", "utf8"));
        });
      },
    },
  ],
  server: { host: "0.0.0.0" },
  build: { outDir: "dist" },
});
