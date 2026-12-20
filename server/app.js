import express from "express";
import { appendFileSync } from "node:fs";
import cors from "cors";
import dotenv from "dotenv";
import { normalizeActionItems } from "./normalize.js";
import { verifyDatabaseConnection } from "./db.js";
import { requireAuth } from "./auth.js";
import organisationRoutes from "./organisationRoutes.js";

dotenv.config({ path: ".env.taskpilot" });
dotenv.config();
const app = express();
const allowedOrigins = new Set((process.env.APP_ORIGINS || "http://localhost:5173")
  .split(",").map((origin) => origin.trim()).filter(Boolean));
app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.has(origin)) return callback(null, true);
    return callback(null, false);
  },
  methods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"]
}));
app.use(express.json({ limit: "100kb" }));
app.use("/api", (req, res, next) => {
  res.on("finish", () => {
    if (res.statusCode >= 400) {
      const line = `[API ${res.statusCode}] ${req.method} ${req.originalUrl}\\n`;
      console.warn(line.trim());
      try { appendFileSync(".taskpilot-debug.log", line); } catch {}
    }
  });
  next();
});
app.use("/api", organisationRoutes);

const systemPrompt = [
  "You convert messy notes into a concise summary and genuinely actionable work.",
  "Return ONLY valid JSON with summary and actionItems. Each action has title, owner, dueDate, priority, confidence and sourceQuote.",
  "Extract only committed, concrete work with an action verb and outcome. Do not extract meetings, appointments, demos, workshops, calendar events, rescheduled sessions or discussion topics as tasks.",
  "Do not convert 'we moved the demo review' into 'schedule demo review'. Do not turn ideas, possibilities or aspirations into commitments.",
  "Assign an owner only when the notes explicitly identify who is responsible. A recipient is not automatically the owner. If unclear, use Unassigned.",
  "Only provide a due date when a clear deadline can be resolved from an explicit reference date. Never use meeting dates as task deadlines.",
  "If a deadline omits its year, do NOT infer the year from today's date or the current year. Relative or ambiguous dates must remain blank. Never guess.",
  "Use High confidence only when the action and its key details are unambiguous. Use Medium for a clear action with some missing details. Use Low only when the action or commitment itself is uncertain.",
  "Priority reflects urgency stated or strongly evidenced; do not mark everything High. Return no actions when no genuine actions exist.",
  "sourceQuote must be a short, exact, verbatim substring from the notes that supports the action. Never invent or paraphrase evidence.",
  "Never invent facts, commitments, owners or deadlines."
].join("\n");

app.post("/api/analyze", requireAuth, async (req, res) => {
  const notes = typeof req.body?.notes === "string" ? req.body.notes.trim() : "";
  if (!notes) return res.status(400).json({ error: "Notes are required." });
  if (notes.length > 16000) return res.status(413).json({ error: "Notes must be under 16,000 characters." });
  if (!process.env.GROQ_API_KEY) return res.status(503).json({ error: "GROQ_API_KEY is not configured in the server environment." });
  try {
    const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: "Bearer " + process.env.GROQ_API_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: process.env.GROQ_MODEL || "openai/gpt-oss-120b",
        temperature: 0.1,
        response_format: { type: "json_object" },
        messages: [{ role: "system", content: systemPrompt }, { role: "user", content: notes }]
      })
    });
    if (!response.ok) {
      console.error("AI provider returned", response.status);
      return res.status(502).json({ error: "The AI provider could not process this note." });
    }
    const payload = await response.json();
    const parsed = JSON.parse(payload.choices?.[0]?.message?.content || "{}");
    res.json({
      summary: String(parsed.summary || "No summary returned.").slice(0, 1200),
      actionItems: normalizeActionItems(parsed.actionItems, notes)
    });
  } catch (error) {
    console.error("Analysis failed:", error.message);
    res.status(500).json({ error: "Unable to analyse these notes right now." });
  }
});

app.get("/api/health", (_req, res) => res.json({ ok: true }));

app.get("/api/health/database", async (_req, res) => {
  try {
    await verifyDatabaseConnection();
    res.json({ ok: true });
  } catch {
    res.status(503).json({ ok: false, error: "Database connection unavailable." });
  }
});
export default app;
