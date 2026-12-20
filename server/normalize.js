export function isValidDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

export function normalizeActionItems(items, sourceText = "") {
  if (!Array.isArray(items)) return [];
  return items.map((item) => {
    const quote = typeof item?.sourceQuote === "string" ? item.sourceQuote.trim().slice(0, 300) : "";
    const verifiedQuote = quote && sourceText.includes(quote) ? quote : "";
    const quoteHasYear = /\b(?:19|20)\d{2}\b/.test(verifiedQuote);
    return {
      title: String(item?.title || "").trim().slice(0, 240),
      owner: String(item?.owner || "Unassigned").trim().slice(0, 80) || "Unassigned",
      dueDate: isValidDate(item?.dueDate) && quoteHasYear ? item.dueDate : "",
      priority: ["High", "Medium", "Low"].includes(item?.priority) ? item.priority : "Medium",
      confidence: ["High", "Medium", "Low"].includes(item?.confidence) ? item.confidence : "Low",
      sourceQuote: verifiedQuote
    };
  }).filter((item) => item.title);
}
