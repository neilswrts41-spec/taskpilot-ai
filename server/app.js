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
      if (process.env.VERCEL !== "1") {
        try { appendFileSync(".taskpilot-debug.log", line); } catch {}
      }
    }
  });
  next();
});
app.use("/api", organisationRoutes);

const systemPrompt = [
  "You convert messy notes into a concise summary and genuinely actionable work.",
  "Return ONLY valid JSON with summary and actionItems. Each action has title, owner, department, dueDate, priority, confidence and sourceQuote.",
  "Set department only when the notes explicitly identify the responsible department or place the action under a clearly labelled department heading. Otherwise use Unassigned.",
  "The department value must exactly match one of the allowed organisation departments supplied with the request. If no allowed department clearly fits, use Unassigned.",
  "Extract every distinct open action or commitment, including work that has not started, is pending, or has no named owner or deadline. Missing owner or deadline is not a reason to omit an action.",
  "Treat statements such as 'the new filing procedure has not yet started' as an open action when the work itself is clear; create a concise action title and leave owner and due date Unassigned/blank.",
  "Treat a concrete instruction such as 'review departmental progress at the next coordination meeting' as an action, not as a meeting event. Do not create a calendar event or invent a date from the meeting reference.",
  "Do not extract work explicitly stated as completed into open actions. Preserve completed work in the summary only.",
  "Do not extract meetings, appointments, demos, workshops, calendar events, rescheduled sessions or discussion topics as tasks unless a separate concrete action is explicitly committed.",
  "Do not convert 'we moved the demo review' into 'schedule demo review'. Do not turn ideas, possibilities or aspirations into commitments.",
  "Return an owner only when the notes explicitly state responsibility (for example, a named person must/will complete the action, is responsible for it, or the action is explicitly assigned to them). A person merely mentioned, copied, addressed, attending, or receiving information is not the owner. A recipient is not automatically the owner. If unclear, use Unassigned.",
  "Only provide a due date when a clear deadline can be resolved from an explicit reference date. Never use meeting dates as task deadlines.",
  "If a deadline omits its year, do NOT infer the year from today's date or the current year. Relative or ambiguous dates must remain blank. Never guess.",
  "Use High confidence only when the action and its key details are unambiguous. Use Medium for a clear action with some missing details. Use Low only when the action or commitment itself is uncertain.",
  "Priority reflects urgency stated or strongly evidenced; do not mark everything High. Return no actions when no genuine actions exist.",
  "sourceQuote must be a short, exact, verbatim substring from the notes that supports the action. Never invent or paraphrase evidence.",
  "Never invent facts, commitments, owners or deadlines."
].join("\n");

app.post("/api/analyze", requireAuth, async (req, res) => {
  const notes = typeof req.body?.notes === "string" ? req.body.notes.trim() : "";
  const allowedDepartments = Array.isArray(req.body?.departments)
    ? req.body.departments.filter((name) => typeof name === "string").map((name) => name.trim()).filter((name) => name.length > 0 && name.length <= 80).slice(0, 50)
    : [];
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
        messages: [
          { role: "system", content: systemPrompt + "\nAllowed organisation departments: " + (allowedDepartments.length ? allowedDepartments.join(", ") : "None supplied; use Unassigned.") },
          { role: "user", content: notes }
        ]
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
      actionItems: normalizeActionItems(parsed.actionItems, notes, allowedDepartments)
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
