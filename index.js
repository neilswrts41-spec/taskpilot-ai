import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import app from "./server/app.js";

if (typeof express !== "function") throw new Error("Express runtime is unavailable.");

const projectRoot = path.dirname(fileURLToPath(import.meta.url));
const clientEntry = path.join(projectRoot, "public", "index.html");

// Serve the Vite build assets from the generated public directory.
// Hashed assets are immutable; the HTML shell remains uncached for fresh deploys.
app.use(express.static(path.join(projectRoot, "public"), {
  index: false,
  maxAge: "1y",
  immutable: true
}));

// Vercel serves files from public/ through its CDN. This fallback keeps
// client-side routes such as /admin and /reports working on direct visits.
app.get(/^\\/(?!api(?:\\/|$)|assets(?:\\/|$)|favicon\\.ico$).*/, (_req, res, next) => {
  res.sendFile(clientEntry, (error) => {
    if (error) next(error);
  });
});

export default app;
