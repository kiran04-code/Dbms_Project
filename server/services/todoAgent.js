import { getDatabaseState } from "../config/database.js";
import {
  createTodoEntry,
  deleteTodoEntry,
  findTodoByReference,
  getTodoDashboard,
  updateTodoEntry,
} from "./todoService.js";

function cleanText(value) {
  return typeof value === "string" ? value.trim() : "";
}

function extractQuotedSegments(prompt) {
  return [...prompt.matchAll(/"(.+?)"/g)].map((match) => cleanText(match[1]));
}

function extractTags(prompt) {
  return [...prompt.matchAll(/#([\w-]+)/g)].map((match) => match[1].toLowerCase());
}

function extractPriority(prompt) {
  const lowered = prompt.toLowerCase();

  if (
    /\b(high priority|priority high|urgent|asap|critical|important)\b/.test(lowered)
  ) {
    return "high";
  }

  if (/\b(low priority|priority low|later|someday)\b/.test(lowered)) {
    return "low";
  }

  if (/\b(medium priority|priority medium|normal priority)\b/.test(lowered)) {
    return "medium";
  }

  return null;
}

function extractStatus(prompt) {
  const lowered = prompt.toLowerCase();

  if (/\b(done|complete|completed|finish|finished|closed)\b/.test(lowered)) {
    return "done";
  }

  if (/\b(in progress|working on|started|start now|active)\b/.test(lowered)) {
    return "in-progress";
  }

  if (/\b(todo|to do|open|pending|backlog)\b/.test(lowered)) {
    return "todo";
  }

  return null;
}

function removeInstructionFragments(text) {
  return cleanText(
    text
      .replace(/\bwith\s+(high|medium|low)\s+priority\b/gi, "")
      .replace(/\bpriority\s*(?:is|to|=)?\s*(high|medium|low)\b/gi, "")
      .replace(
        /\b(?:mark|set)\s+(?:it\s+)?(?:as\s+)?(done|complete|completed|in progress|todo|open|pending)\b/gi,
        "",
      )
      .replace(/\bso that\b[\s\S]*$/i, "")
      .replace(/\bbecause\b[\s\S]*$/i, "")
      .replace(/\bpurpose\s*:\s*[\s\S]*$/i, "")
      .replace(/\bgoal\s*:\s*[\s\S]*$/i, "")
      .replace(/\bdetails?\s*:\s*[\s\S]*$/i, "")
      .replace(/\s{2,}/g, " ")
      .replace(/[.]+$/g, ""),
  );
}

function extractField(prompt, names) {
  const pattern = new RegExp(`\\b(?:${names})\\s*[:\\-]\\s*(.+)$`, "i");
  const match = prompt.match(pattern);
  return match ? cleanText(match[1]) : "";
}

function extractTarget(prompt, verbs) {
  const quotedSegments = extractQuotedSegments(prompt);

  if (quotedSegments.length > 0) {
    return quotedSegments[0];
  }

  const idMatch = prompt.match(/\b([a-f0-9]{24}|[0-9a-f]{8}-[0-9a-f-]{27})\b/i);

  if (idMatch) {
    return idMatch[1];
  }

  const verbPattern = verbs.join("|");
  const match = prompt.match(new RegExp(`\\b(?:${verbPattern})\\b\\s+(.+)`, "i"));

  if (!match) {
    return "";
  }

  return removeInstructionFragments(
    match[1]
      .replace(/^(?:the|this|my|todo|task)\s+/i, "")
      .replace(/\bto\b[\s\S]*$/i, ""),
  );
}

function extractCreatePayload(prompt) {
  const quotedSegments = extractQuotedSegments(prompt);
  let title = quotedSegments[0] || "";

  if (!title) {
    const match = prompt.match(
      /\b(?:add|create|make|plan|remember)\b(?:\s+(?:a|an|new))?(?:\s+(?:todo|task))?(?:\s+(?:to|for|about))?\s+(.+)/i,
    );

    title = match ? removeInstructionFragments(match[1]) : "";
  }

  const purpose =
    extractField(prompt, "purpose|goal") ||
    cleanText(prompt.match(/\bso that\s+(.+)$/i)?.[1]) ||
    cleanText(prompt.match(/\bbecause\s+(.+)$/i)?.[1]);
  const details = extractField(prompt, "details|note|notes");

  return {
    title,
    details,
    purpose,
    priority: extractPriority(prompt) || "medium",
    status: extractStatus(prompt) || "todo",
    tags: extractTags(prompt),
    source: "agent",
  };
}

function extractUpdatePayload(prompt) {
  const quotedSegments = extractQuotedSegments(prompt);
  const target =
    quotedSegments[0] ||
    extractTarget(prompt, ["update", "edit", "change", "rename", "mark", "set"]);
  const updates = {};

  if (quotedSegments.length > 1) {
    updates.title = quotedSegments[1];
  } else {
    const renameMatch = prompt.match(/\b(?:rename|change)\b[\s\S]*?\bto\b\s+(.+)/i);

    if (renameMatch) {
      const possibleTitle = removeInstructionFragments(renameMatch[1]);

      if (possibleTitle && !extractStatus(possibleTitle) && !extractPriority(possibleTitle)) {
        updates.title = possibleTitle;
      }
    }
  }

  const status = extractStatus(prompt);

  if (status) {
    updates.status = status;
  }

  const priority = extractPriority(prompt);

  if (priority) {
    updates.priority = priority;
  }

  const purpose = extractField(prompt, "purpose|goal");

  if (purpose) {
    updates.purpose = purpose;
  }

  const details = extractField(prompt, "details|note|notes");

  if (details) {
    updates.details = details;
  }

  return {
    target,
    updates,
  };
}

function buildInsight(todos) {
  if (todos.length === 0) {
    return "No todos yet. Ask the agent to create one, and it will also describe the purpose behind it.";
  }

  const inProgress = todos.filter((todo) => todo.status === "in-progress").length;
  const highPriority = todos.filter((todo) => todo.priority === "high").length;
  const nextFocus = todos.find((todo) => todo.status !== "done");

  if (!nextFocus) {
    return "Everything is done. You can use the prompt box to plan the next batch of work.";
  }

  return `${inProgress} item(s) are in progress and ${highPriority} high-priority item(s) need attention. Next focus: "${nextFocus.title}" for ${nextFocus.purpose}`;
}

function formatTodoLine(todo) {
  return `"${todo.title}" is ${todo.status} with ${todo.priority} priority. Purpose: ${todo.purpose}`;
}

function buildResponse({ intent, message, focusTodo = null, suggestions = [] }, dashboard) {
  return {
    intent,
    message,
    focusTodo,
    todos: dashboard.todos,
    stats: dashboard.stats,
    insight: buildInsight(dashboard.todos),
    suggestions,
    dataSource: getDatabaseState(),
  };
}

export async function runTodoAgent(prompt) {
  const safePrompt = cleanText(prompt);
  const lowered = safePrompt.toLowerCase();
  const dashboard = await getTodoDashboard();

  if (!safePrompt) {
    return buildResponse(
      {
        intent: "clarify",
        message:
          'Share a prompt like "create a todo to polish the dashboard" or "mark \\"Ship landing page\\" done".',
        suggestions: [
          'Create "Review backlog" with high priority',
          "Show all todos",
          'Delete "Old reminder"',
        ],
      },
      dashboard,
    );
  }

  if (
    /\b(show|list|display|summarize|what(?:'s| is)? on)\b/.test(lowered) &&
    /\b(todo|todos|task|tasks|board|list)\b/.test(lowered)
  ) {
    const lines =
      dashboard.todos.length > 0
        ? dashboard.todos.slice(0, 5).map(formatTodoLine).join(" ")
        : "There are no todos yet.";

    return buildResponse(
      {
        intent: "list",
        message: `Here is the current board. ${lines}`,
        suggestions: [
          'Create "Prepare sprint review"',
          'Mark "Prepare sprint review" in progress',
        ],
      },
      dashboard,
    );
  }

  if (/\b(delete|remove|clear)\b/.test(lowered)) {
    const target = extractTarget(safePrompt, ["delete", "remove", "clear"]);

    if (!target) {
      return buildResponse(
        {
          intent: "clarify",
          message: 'Tell me which todo to delete. Quotes help, for example: delete "Old reminder".',
        },
        dashboard,
      );
    }

    const matchedTodo = await findTodoByReference(target);

    if (!matchedTodo) {
      return buildResponse(
        {
          intent: "clarify",
          message: `I could not find a todo matching "${target}".`,
        },
        dashboard,
      );
    }

    await deleteTodoEntry(matchedTodo.id);
    const refreshedDashboard = await getTodoDashboard();

    return buildResponse(
      {
        intent: "delete",
        message: `Deleted "${matchedTodo.title}".`,
        focusTodo: matchedTodo,
      },
      refreshedDashboard,
    );
  }

  if (/\b(update|edit|change|rename|mark|set)\b/.test(lowered)) {
    const { target, updates } = extractUpdatePayload(safePrompt);

    if (!target) {
      return buildResponse(
        {
          intent: "clarify",
          message:
            'Tell me which todo to update. Example: mark "Plan client demo" done.',
        },
        dashboard,
      );
    }

    if (Object.keys(updates).length === 0) {
      return buildResponse(
        {
          intent: "clarify",
          message:
            'Tell me what to change as well. Example: update "Plan client demo" priority high.',
        },
        dashboard,
      );
    }

    const matchedTodo = await findTodoByReference(target);

    if (!matchedTodo) {
      return buildResponse(
        {
          intent: "clarify",
          message: `I could not find a todo matching "${target}".`,
        },
        dashboard,
      );
    }

    const updatedTodo = await updateTodoEntry(matchedTodo.id, updates);
    const refreshedDashboard = await getTodoDashboard();

    return buildResponse(
      {
        intent: "update",
        message: `Updated "${updatedTodo.title}". ${formatTodoLine(updatedTodo)}`,
        focusTodo: updatedTodo,
      },
      refreshedDashboard,
    );
  }

  if (/\b(add|create|make|plan|remember)\b/.test(lowered) && /\b(todo|task)\b/.test(lowered)) {
    const payload = extractCreatePayload(safePrompt);

    if (!payload.title) {
      return buildResponse(
        {
          intent: "clarify",
          message:
            'I can create it, but I still need the todo text. Example: create "Finish hero section" with high priority.',
        },
        dashboard,
      );
    }

    const todo = await createTodoEntry(payload);
    const refreshedDashboard = await getTodoDashboard();

    return buildResponse(
      {
        intent: "create",
        message: `Created "${todo.title}". ${formatTodoLine(todo)}`,
        focusTodo: todo,
      },
      refreshedDashboard,
    );
  }

  return buildResponse(
    {
      intent: "guide",
      message:
        'I can create, update, delete, and summarize todos from a natural prompt. Try "create a todo to ship onboarding flow" or "show all todos".',
      suggestions: [
        'Create "Record product demo" with high priority',
        'Mark "Record product demo" done',
        "Show all todos",
      ],
    },
    dashboard,
  );
}
