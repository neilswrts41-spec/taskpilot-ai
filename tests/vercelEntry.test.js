import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import app from "../index.js";

const clientEntry = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../public/index.html");

test("Vercel Express entry serves API health and client-side routes", async (t) => {
  if (!existsSync(clientEntry)) {
    t.skip("Run npm run build first to generate the Vercel static client.");
    return;
  }

  const server = app.listen(0);
  try {
    const base = "http://127.0.0.1:" + server.address().port;
    const health = await fetch(base + "/api/health");
    assert.equal(health.status, 200);
    assert.deepEqual(await health.json(), { ok: true });

    const dashboard = await fetch(base + "/dashboard");
    assert.equal(dashboard.status, 200);
    assert.match(dashboard.headers.get("content-type") || "", /text\/html/);
    assert.match(await dashboard.text(), /id="root"/);
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
});
