import "dotenv/config";
import express from "express";
import path from "node:path";
import app from "./app.ts";
if (process.env.NODE_ENV === "production") {
  app.use(express.static(path.resolve("dist")));
  app.get("/{*path}", (_req, res) =>
    res.sendFile(path.resolve("dist/index.html")),
  );
} else {
  const { createServer } = await import("vite");
  const vite = await createServer({
    server: { middlewareMode: true },
    appType: "spa",
  });
  app.use(vite.middlewares);
}
const port = Number(process.env.PORT) || 3000;
app.listen(port, "0.0.0.0", () =>
  console.log("TableTalk is running at http://localhost:" + port),
);
