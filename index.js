import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import app from "./server/app.js";

if (typeof express !== "function") throw new Error("Express runtime is unavailable.");

const projectRoot = path.dirname(fileURLToPath(import.meta.url));
const clientEntry = path.join(projectRoot, "public", "index.html");

// Vite's hashed assets can be cached long-term; other public files stay revalidatable.
app.use("/assets", express.static(path.join(projectRoot, "public", "assets"), {
  maxAge: "1y",
  immutable: true
}));
app.use(express.static(path.join(projectRoot, "public"), {
  index: false
}));

// Keep client-side routes such as /admin and /reports working on direct visits.
app.get(/^\/(?!api(?:\/|$)|assets(?:\/|$)|favicon\.ico$).*/, (_req, res, next) => {
  res.sendFile(clientEntry, (error) => {
    if (error) next(error);
  });
});

export default app;
