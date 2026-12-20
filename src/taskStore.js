export function loadTasks(storage = globalThis.localStorage) {
  try {
    const parsed = JSON.parse(storage?.getItem("taskpilot-tasks") || "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item) => item && typeof item === "object" && typeof item.title === "string" && item.title.trim())
      .map((item) => ({
        ...item,
        id: typeof item.id === "string" && item.id ? item.id : `recovered-${Math.random().toString(36).slice(2)}`,
        owner: typeof item.owner === "string" ? item.owner : "Unassigned",
        department: typeof item.department === "string" && item.department ? item.department : "Unassigned",
        dueDate: typeof item.dueDate === "string" ? item.dueDate : "",
        priority: ["High", "Medium", "Low"].includes(item.priority) ? item.priority : "Medium",
        confidence: ["High", "Medium", "Low"].includes(item.confidence) ? item.confidence : "Low",
        status: item.status === "done" ? "done" : "open"
      }));
  } catch { return []; }
}

export function saveTasks(tasks, storage = globalThis.localStorage) {
  try { storage?.setItem("taskpilot-tasks", JSON.stringify(tasks)); return true; }
  catch { return false; }
}
