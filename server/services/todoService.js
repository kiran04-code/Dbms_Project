import { getTodoStore } from "../config/database.js";

const STATUS_VALUES = new Set(["todo", "in-progress", "done"]);
const PRIORITY_VALUES = new Set(["low", "medium", "high"]);
const PRIORITY_WEIGHT = {
  high: 0,
  medium: 1,
  low: 2,
};
const STATUS_WEIGHT = {
  "in-progress": 0,
  todo: 1,
  done: 2,
};

function createHttpError(message, statusCode = 400) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

function cleanText(value) {
  return typeof value === "string" ? value.trim() : "";
}

function normalizeTags(tags) {
  if (Array.isArray(tags)) {
    return [...new Set(tags.map((tag) => cleanText(tag)).filter(Boolean))];
  }

  if (typeof tags === "string") {
    return [...new Set(tags.split(",").map((tag) => cleanText(tag)).filter(Boolean))];
  }

  return [];
}

function derivePurpose({ title, details, purpose }) {
  const safePurpose = cleanText(purpose);

  if (safePurpose) {
    return safePurpose;
  }

  const safeDetails = cleanText(details);

  if (safeDetails) {
    return `Use "${title}" to move this work forward: ${safeDetails}`;
  }

  return `Keep "${title}" visible so it gets completed with clear ownership.`;
}

function hasAutoDerivedPurpose(todo) {
  return (
    cleanText(todo.purpose) ===
    derivePurpose({
      title: cleanText(todo.title),
      details: cleanText(todo.details),
      purpose: "",
    })
  );
}

function normalizePayload(payload, mode = "create") {
  const title = cleanText(payload.title);

  if (mode === "create" && !title) {
    throw createHttpError("A todo title is required.");
  }

  if (mode === "update" && !title && Object.keys(payload).length === 0) {
    throw createHttpError("Provide at least one field to update.");
  }

  const normalized = {};

  if (title) {
    normalized.title = title;
  }

  if ("details" in payload) {
    normalized.details = cleanText(payload.details);
  }

  if ("purpose" in payload || mode === "create") {
    normalized.purpose = derivePurpose({
      title: title || cleanText(payload.existingTitle),
      details: "details" in normalized ? normalized.details : cleanText(payload.details),
      purpose: payload.purpose,
    });
  }

  if ("status" in payload) {
    if (!STATUS_VALUES.has(payload.status)) {
      throw createHttpError("Status must be todo, in-progress, or done.");
    }

    normalized.status = payload.status;
  } else if (mode === "create") {
    normalized.status = "todo";
  }

  if ("priority" in payload) {
    if (!PRIORITY_VALUES.has(payload.priority)) {
      throw createHttpError("Priority must be low, medium, or high.");
    }

    normalized.priority = payload.priority;
  } else if (mode === "create") {
    normalized.priority = "medium";
  }

  if ("tags" in payload || mode === "create") {
    normalized.tags = normalizeTags(payload.tags);
  }

  if ("source" in payload || mode === "create") {
    normalized.source = payload.source || "manual";
  }

  return normalized;
}

function sortTodos(todos) {
  return [...todos].sort((first, second) => {
    const statusComparison = STATUS_WEIGHT[first.status] - STATUS_WEIGHT[second.status];

    if (statusComparison !== 0) {
      return statusComparison;
    }

    const priorityComparison =
      PRIORITY_WEIGHT[first.priority] - PRIORITY_WEIGHT[second.priority];

    if (priorityComparison !== 0) {
      return priorityComparison;
    }

    return new Date(second.updatedAt).getTime() - new Date(first.updatedAt).getTime();
  });
}

export function buildTodoStats(todos) {
  return {
    total: todos.length,
    todo: todos.filter((todo) => todo.status === "todo").length,
    inProgress: todos.filter((todo) => todo.status === "in-progress").length,
    done: todos.filter((todo) => todo.status === "done").length,
    highPriority: todos.filter((todo) => todo.priority === "high").length,
  };
}

export async function getTodoDashboard() {
  const store = getTodoStore();
  const todos = sortTodos(await store.getAll());

  return {
    todos,
    stats: buildTodoStats(todos),
  };
}

export async function createTodoEntry(payload) {
  const store = getTodoStore();
  const normalized = normalizePayload(payload, "create");
  return store.create(normalized);
}

export async function updateTodoEntry(id, payload) {
  const store = getTodoStore();
  const existingTodo = await store.findById(id);

  if (!existingTodo) {
    throw createHttpError("Todo not found.", 404);
  }

  const normalized = normalizePayload(
    {
      ...payload,
      existingTitle: existingTodo.title,
    },
    "update",
  );

  if (
    !("purpose" in payload) &&
    (normalized.title || "details" in normalized)
  ) {
    const nextTitle = normalized.title || existingTodo.title;
    const nextDetails =
      "details" in normalized ? normalized.details : cleanText(existingTodo.details);

    if (hasAutoDerivedPurpose(existingTodo)) {
      normalized.purpose = derivePurpose({
        title: nextTitle,
        details: nextDetails,
        purpose: "",
      });
    } else if (!normalized.purpose) {
      normalized.purpose = existingTodo.purpose;
    }
  }

  const todo = await store.update(id, normalized);

  if (!todo) {
    throw createHttpError("Todo not found.", 404);
  }

  return todo;
}

export async function deleteTodoEntry(id) {
  const store = getTodoStore();
  const todo = await store.delete(id);

  if (!todo) {
    throw createHttpError("Todo not found.", 404);
  }

  return todo;
}

export async function findTodoByReference(reference) {
  const query = cleanText(reference).toLowerCase();

  if (!query) {
    return null;
  }

  const { todos } = await getTodoDashboard();

  const exactIdMatch = todos.find((todo) => todo.id.toLowerCase() === query);

  if (exactIdMatch) {
    return exactIdMatch;
  }

  const exactTitleMatch = todos.find((todo) => todo.title.toLowerCase() === query);

  if (exactTitleMatch) {
    return exactTitleMatch;
  }

  return (
    todos.find((todo) => todo.title.toLowerCase().includes(query)) ||
    todos.find((todo) => todo.tags.some((tag) => tag.toLowerCase() === query)) ||
    null
  );
}
