export function isValidDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function dateFromVerifiedQuote(quote) {
  if (!quote) return "";
  const iso = quote.match(/\b((?:19|20)\d{2})-(\d{2})-(\d{2})\b/);
  if (iso && isValidDate(iso[0])) return iso[0];
  const months = { january: "01", february: "02", march: "03", april: "04", may: "05", june: "06", july: "07", august: "08", september: "09", october: "10", november: "11", december: "12" };
  const date = quote.match(/\b(\d{1,2})\s+(January|February|March|April|May|June|July|August|September|October|November|December)\s+((?:19|20)\d{2})\b/i)
    || quote.match(/\b(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{1,2}),?\s+((?:19|20)\d{2})\b/i);
  if (!date) return "";
  const day = /^\d/.test(date[1]) ? date[1] : date[2];
  const month = /^\d/.test(date[1]) ? date[2] : date[1];
  const year = date[3];
  const candidate = year + "-" + months[month.toLowerCase()] + "-" + String(day).padStart(2, "0");
  return isValidDate(candidate) ? candidate : "";
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^$(){}|[\]\\]/g, "\\$&");
}

function resolveDepartmentHeading(heading, departmentNames) {
  const normalized = String(heading || "").trim().toLowerCase();
  const exact = departmentNames.find((name) => name.toLowerCase() === normalized);
  if (exact) return exact;
  const aliases = { hr: "Human Resources" };
  const canonical = aliases[normalized];
  return canonical && departmentNames.find((name) => name.toLowerCase() === canonical.toLowerCase()) || "";
}

function ownerFromVerifiedQuote(candidate, quote) {
  const owner = typeof candidate === "string" ? candidate.trim().slice(0, 80) : "";
  const generic = new Set(["", "unassigned", "unknown", "none", "n/a", "i", "we", "me", "us", "someone", "the team", "team"]);
  if (generic.has(owner.toLowerCase()) || !quote) return "Unassigned";
  const escaped = escapeRegExp(owner);
  const namedPerson = "(^|[^\\p{L}\\p{N}])" + escaped + "(?=$|[^\\p{L}\\p{N}])";
  const forward = new RegExp(namedPerson + "\\s+(?:must|will|shall|should|needs? to|has to|is to|is responsible for|will be responsible for|owns|has been assigned to|is assigned to|will take responsibility for)\\b", "iu");
  const reverse = new RegExp("\\b(?:assigned to|responsible person is|owner is|will be handled by|to be completed by|completed by|prepared by|reviewed by|submitted by|delivered by|led by)\\s+" + escaped + "(?=$|[^\\p{L}\\p{N}])", "iu");
  return forward.test(quote) || reverse.test(quote) ? owner : "Unassigned";
}

function departmentFromVerifiedQuote(sourceText, quote, departmentNames) {
  if (!quote) return "Unassigned";
  const lines = String(sourceText || "").split(/\r?\n/);
  const lineIndex = lines.findIndex((line) => line.includes(quote));
  if (lineIndex < 0) return "Unassigned";
  const line = lines[lineIndex];
  const inlineMatch = departmentNames.find((name) =>
    new RegExp("\\b(?:department|team)\\s*[:\\-]\\s*" + escapeRegExp(name) + "\\b", "i").test(line)
  );
  if (inlineMatch) return inlineMatch;
  for (let index = lineIndex - 1; index >= 0; index -= 1) {
    const raw = lines[index].trim();
    if (!raw) break;
    const heading = raw
      .replace(/^#+\s*/, "")
      .replace(/^\*+|\*+$/g, "")
      .replace(/^\s*\d+[.)]\s*/, "")
      .replace(/:\s*$/, "")
      .trim();
    const matched = resolveDepartmentHeading(heading, departmentNames);
    if (matched) return matched;
    if (raw.endsWith(":")) return "Unassigned";
  }
  return "Unassigned";
}

export function normalizeActionItems(items, sourceText = "", allowedDepartments = []) {
  if (!Array.isArray(items)) return [];
  const departmentNames = Array.isArray(allowedDepartments)
    ? allowedDepartments.filter((name) => typeof name === "string").map((name) => name.trim()).filter(Boolean)
    : [];
  // Deterministically preserve explicit "not yet started" work so the model cannot omit it.
  const supplementedItems = [...items];
  const notStartedPattern = /^\s*[-*]\s*(.+?)\s+(?:has|have) not yet started\.?\s*$/gim;
  for (const match of sourceText.matchAll(notStartedPattern)) {
    const quote = match[0].trim().replace(/^[-*]\s*/, "").replace(/\s*$/, "");
    const work = match[1].trim();
    const alreadyCaptured = supplementedItems.some((item) =>
      typeof item?.sourceQuote === "string" && item.sourceQuote.toLowerCase().includes(work.toLowerCase())
    );
    if (alreadyCaptured) continue;
    const precedingLines = sourceText.slice(0, match.index).split(/\r?\n/).reverse();
    const heading = precedingLines.find((line) => resolveDepartmentHeading(
      line.replace(/[*#]/g, "").replace(/^\s*\d+\.\s*/, "").trim().replace(/:$/, ""),
      departmentNames
    ));
    const department = heading
      ? resolveDepartmentHeading(
          heading.replace(/[*#]/g, "").replace(/^\s*\d+\.\s*/, "").trim().replace(/:$/, ""),
          departmentNames
        ) || "Unassigned"
      : "Unassigned";
    const title = "Start " + work.charAt(0).toLowerCase() + work.slice(1);
    supplementedItems.push({
      title,
      owner: "Unassigned",
      department,
      dueDate: "",
      priority: "Medium",
      confidence: "High",
      sourceQuote: quote
    });
  }
  return supplementedItems.map((item) => {
    const quote = typeof item?.sourceQuote === "string" ? item.sourceQuote.trim().slice(0, 300) : "";
    // Expand a valid model quote to its complete source sentence so a shortened quote
    // cannot hide a deadline or other owner evidence later in the same sentence.
    const evidenceLine = quote
      ? sourceText.split(/\r?\n/).find((line) => line.includes(quote)) || ""
      : "";
    const verifiedQuote = evidenceLine
      ? evidenceLine.split(/(?<=[.!?])\s+/).find((sentence) => sentence.includes(quote))?.trim()
        .replace(/^[-*]\s*/, "").replace(/^\*\*(.*)\*\*$/, "$1").slice(0, 300) || ""
      : "";
    const evidencedDate = dateFromVerifiedQuote(verifiedQuote);
    const owner = ownerFromVerifiedQuote(item?.owner, verifiedQuote);
    const department = departmentFromVerifiedQuote(sourceText, verifiedQuote, departmentNames);
    return {
      title: String(item?.title || "").trim().slice(0, 240),
      owner,
      department,
      dueDate: evidencedDate,
      priority: ["High", "Medium", "Low"].includes(item?.priority) ? item.priority : "Medium",
      confidence: ["High", "Medium", "Low"].includes(item?.confidence) ? item.confidence : "Low",
      sourceQuote: verifiedQuote
    };
  }).filter((item) => item.title);
}
