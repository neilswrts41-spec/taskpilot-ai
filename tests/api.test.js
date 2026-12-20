import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import app from "../server/app.js";

app.locals.skipAuthForTests = true;

function request(server, method, path, body) {
  return new Promise((resolve, reject) => {
    const data = body === undefined ? "" : JSON.stringify(body);
    const req = http.request({
      hostname: "127.0.0.1",
      port: server.address().port,
      path,
      method,
      headers: data ? { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(data) } : {}
    }, (res) => {
      let raw = "";
      res.setEncoding("utf8");
      res.on("data", (chunk) => raw += chunk);
      res.on("end", () => resolve({ status: res.statusCode, body: raw ? JSON.parse(raw) : null }));
    });
    req.on("error", reject);
    if (data) req.write(data);
    req.end();
  });
}

test("analysis endpoint rejects requests without an authenticated session", async () => {
  const server = app.listen(0);
  app.locals.skipAuthForTests = false;
  try {
    const result = await request(server, "POST", "/api/analyze", { notes: "Please investigate the issue." });
    assert.equal(result.status, 401);
    assert.equal(result.body.error, "Authentication is required.");
  } finally {
    app.locals.skipAuthForTests = true;
    server.close();
  }
});

test("API validates empty notes before contacting the provider", async () => {
  const server = app.listen(0);
  try {
    const result = await request(server, "POST", "/api/analyze", { notes: "   " });
    assert.equal(result.status, 400);
    assert.equal(result.body.error, "Notes are required.");
  } finally { server.close(); }
});

test("API rejects notes exceeding the documented size limit", async () => {
  const server = app.listen(0);
  try {
    const result = await request(server, "POST", "/api/analyze", { notes: "x".repeat(16001) });
    assert.equal(result.status, 413);
  } finally { server.close(); }
});

test("API returns sanitized model output and only literal source evidence", async () => {
  const originalFetch = globalThis.fetch;
  const originalKey = process.env.GROQ_API_KEY;
  process.env.GROQ_API_KEY = "test-key-not-a-real-secret";
  globalThis.fetch = async () => ({
    ok: true,
    json: async () => ({ choices: [{ message: { content: JSON.stringify({
      summary: "Two actions identified.",
      actionItems: [
        { title: "Investigate sign-in issue", owner: "Thandi", dueDate: "2026-12-22", priority: "High", confidence: "High", sourceQuote: "Thandi will investigate the sign-in issue by 22 December 2026." },
        { title: "Invented evidence action", sourceQuote: "This sentence is not in the notes.", dueDate: "2026-02-30" }
      ]
    }) } }] })
  });
  const server = app.listen(0);
  try {
    const result = await request(server, "POST", "/api/analyze", { notes: "Thandi will investigate the sign-in issue by 22 December 2026." });
    assert.equal(result.status, 200);
    assert.equal(result.body.actionItems[0].sourceQuote, "Thandi will investigate the sign-in issue by 22 December 2026.");
    assert.equal(result.body.actionItems[0].dueDate, "2026-12-22");
    assert.equal(result.body.actionItems[1].sourceQuote, "");
    assert.equal(result.body.actionItems[1].dueDate, "");
  } finally {
    server.close();
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.GROQ_API_KEY;
    else process.env.GROQ_API_KEY = originalKey;
  }
});

test("API does not expose provider response details on upstream failure", async () => {
  const originalFetch = globalThis.fetch;
  const originalKey = process.env.GROQ_API_KEY;
  process.env.GROQ_API_KEY = "test-key-not-a-real-secret";
  globalThis.fetch = async () => ({ ok: false, status: 401 });
  const server = app.listen(0);
  try {
    const result = await request(server, "POST", "/api/analyze", { notes: "Please investigate the issue." });
    assert.equal(result.status, 502);
    assert.equal(result.body.error, "The AI provider could not process this note.");
    assert.equal(JSON.stringify(result.body).includes("test-key"), false);
  } finally {
    server.close();
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.GROQ_API_KEY;
    else process.env.GROQ_API_KEY = originalKey;
  }
});

test("health endpoint responds without an AI key", async () => {
  const server = app.listen(0);
  try {
    const result = await request(server, "GET", "/api/health");
    assert.deepEqual(result, { status: 200, body: { ok: true } });
  } finally { server.close(); }
});
