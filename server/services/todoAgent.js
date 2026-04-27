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
  return [...prompt.matchAll(/["']([^"']+?)["']/g)].map((match) => cleanText(match[1]));
}

function stripOuterQuotes(value) {
  return cleanText(value.replace(/^["']+|["']+$/g, ""));
}

function extractTags(prompt) {
  return [...prompt.matchAll(/#([\w-]+)/g)].map((match) => match[1].toLowerCase());
}

function extractPriority(prompt) {
  const lowered = prompt.toLowerCase();

  if (
    /\b(high priority|priority high|priority to high|priority = high|urgent|asap|critical|important)\b/.test(lowered)
  ) {
    return "high";
  }

  if (/\b(low priority|priority low|priority to low|priority = low|later|someday)\b/.test(lowered)) {
    return "low";
  }

  if (/\b(medium priority|priority medium|priority to medium|priority = medium|normal priority)\b/.test(lowered)) {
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

  if (/\b(todo|to do|open|pending|backlog|reopen)\b/.test(lowered)) {
    return "todo";
  }

  return null;
}

function extractCreateStatus(prompt) {
  const lowered = prompt.toLowerCase();

  if (/\b(done|complete|completed)\b/.test(lowered)) {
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

function hasTodoNoun(lowered) {
  return /\b(todo|todos|task|tasks|board|list|backlog|item|items)\b/.test(lowered);
}

function hasDeleteVerb(lowered) {
  return /\b(delete|remove|clear|erase|wipe|purge)\b/.test(lowered);
}

function hasUpdateVerb(lowered) {
  return /\b(update|edit|change|rename|mark|set|move|complete|finish|reopen)\b/.test(lowered);
}

function hasCreateVerb(lowered) {
  return /\b(add|create|make|plan|remember)\b/.test(lowered);
}

function isUpdateIntent(lowered) {
  return (
    hasUpdateVerb(lowered) ||
    (/\bpriority\b/.test(lowered) && /\b(set|change|make|update)\b/.test(lowered)) ||
    (/\b(high|medium|low)\s+priority\b/.test(lowered) && /\bmake\b/.test(lowered))
  );
}

function isCreateIntent(prompt, lowered) {
  return (
    hasCreateVerb(lowered) &&
    (
      /\b(todo|todos|task|tasks|list)\b/.test(lowered) ||
      extractQuotedSegments(prompt).length > 0 ||
      /\b(?:add|create|make|plan|remember)\b\s+.+/i.test(prompt)
    )
  );
}

function extractWordTokens(lowered) {
  return lowered.match(/[a-z]+/g) || [];
}

function hasAllKeyword(lowered) {
  return extractWordTokens(lowered).some(
    (token) => token === "all" || token === "everything" || token === "every" || token.startsWith("all"),
  );
}

function isDeleteAllIntent(lowered) {
  return (
    hasDeleteVerb(lowered) &&
    (
      hasAllKeyword(lowered) ||
      /\b(entire|whole|full)\s+(?:board|list|backlog)\b/.test(lowered) ||
      /\bclear\b\s+(?:the\s+)?(?:board|list|backlog)\b/.test(lowered)
    ) &&
    hasTodoNoun(lowered)
  );
}

function getBulkDeleteFilter(lowered) {
  if (/\b(done|completed|finished|closed)\b/.test(lowered)) {
    return { status: "done", label: "completed" };
  }

  if (/\b(in progress|active|started|working on)\b/.test(lowered)) {
    return { status: "in-progress", label: "in-progress" };
  }

  if (/\b(open|pending|todo|to do|backlog)\b/.test(lowered)) {
    return { status: "todo", label: "open" };
  }

  return null;
}

function removeInstructionFragments(text) {
  return cleanText(
    text
      .replace(/\b(?:add|create|make|plan|remember)\b(?:\s+(?:a|an|new|some))?/gi, "")
      .replace(/\b(?:todo|todos|task|tasks|list)\b/gi, "")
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
      .replace(/\bfrom\s+(?:db|database|mongo|mongodb)\b[\s\S]*$/i, "")
      .replace(/^(?:and|then)\s+/i, "")
      .replace(/^[-*•]\s*/g, "")
      .replace(/^\d+[.):-]?\s*/g, "")
      .replace(/\s+(?:and|then|is)\s*$/i, "")
      .replace(/\s{2,}/g, " ")
      .replace(/[.]+$/g, ""),
  );
}

function cleanListItem(text) {
  return stripOuterQuotes(removeInstructionFragments(text));
}

function stripCreatePrefix(prompt) {
  return cleanText(
    prompt
      .replace(/^\s*(?:please\s+)?(?:add|create|make|plan|remember)\b/i, "")
      .replace(/^\s*(?:me\s+)?(?:a|an|new|some)?\s*/i, "")
      .replace(/^\s*(?:todo|todos|task|tasks)\b/i, "")
      .replace(/^\s*(?:list|batch)\b/i, "")
      .replace(/^\s*of\b/i, "")
      .replace(/^\s*[:\-]\s*/i, ""),
  );
}

function extractNumberedTitles(text) {
  const matches = [
    ...cleanText(text.replace(/\r\n/g, "\n")).matchAll(
      /(?:^|[\s\n])\d+[.):-]?\s+([\s\S]*?)(?=(?:[\s\n]+\d+[.):-]?\s+)|$)/g,
    ),
  ];

  if (matches.length < 2) {
    return [];
  }

  return matches.map((match) => cleanListItem(match[1])).filter(Boolean);
}

function extractDelimitedTitles(text) {
  const normalized = cleanText(text.replace(/\r\n/g, "\n"));
  const candidates = normalized
    .split(/\s*(?:,|;|\n|\band then\b|\bthen\b)\s*/i)
    .map(cleanListItem)
    .filter(Boolean);

  return candidates.length > 1 ? candidates : [];
}

function extractField(prompt, names) {
  const pattern = new RegExp(`\\b(?:${names})\\s*[:\\-]\\s*(.+)$`, "i");
  const match = prompt.match(pattern);
  return match ? cleanText(match[1]) : "";
}

function sanitizeReferenceTarget(value) {
  return cleanText(
    value
      .replace(/\bfrom\s+(?:db|database|mongo|mongodb)\b[\s\S]*$/i, "")
      .replace(/\bstatus\b[\s\S]*$/i, "")
      .replace(/\bwith\s+(high|medium|low)\s+priority\b[\s\S]*$/i, "")
      .replace(/\bpriority\s*(?:is|to|=)?\s*(high|medium|low)\b[\s\S]*$/i, "")
      .replace(/\b(?:done|complete|completed|in progress|todo|open|pending|closed|finished)\b[\s\S]*$/i, "")
      .replace(/\bpurpose\s*:\s*[\s\S]*$/i, "")
      .replace(/\bdetails?\s*:\s*[\s\S]*$/i, "")
      .replace(/\bnote[s]?\s*:\s*[\s\S]*$/i, "")
      .replace(/\s{2,}/g, " ")
      .replace(/[.]+$/g, ""),
  );
}

function hasStatusInstruction(prompt) {
  const lowered = prompt.toLowerCase();

  return (
    /\bstatus\b/.test(lowered) ||
    /\b(mark|move|complete|finish|reopen)\b/.test(lowered) ||
    Boolean(normalizeStatusValue(lowered))
  );
}

function normalizeStatusValue(value) {
  const lowered = cleanText(value).toLowerCase();

  if (!lowered) {
    return "";
  }

  if (/(?:in progress|in-progress|active|started|working on)/.test(lowered)) {
    return "in-progress";
  }

  if (/(?:done|complete|completed|finish|finished|closed)/.test(lowered)) {
    return "done";
  }

  if (/(?:todo|to do|open|pending|reopen|backlog)/.test(lowered)) {
    return "todo";
  }

  return "";
}

function normalizePriorityValue(value) {
  const lowered = cleanText(value).toLowerCase();

  if (/\bhigh\b/.test(lowered)) {
    return "high";
  }

  if (/\bmedium\b/.test(lowered)) {
    return "medium";
  }

  if (/\blow\b/.test(lowered)) {
    return "low";
  }

  return "";
}

function findTodoMentionInPrompt(prompt, todos) {
  const lowered = cleanText(prompt).toLowerCase();

  return [...todos]
    .sort((first, second) => second.title.length - first.title.length)
    .find((todo) => lowered.includes(todo.title.toLowerCase())) || null;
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

  return sanitizeReferenceTarget(
    removeInstructionFragments(
      match[1]
      .replace(/^(?:the|this|my|todo|task)\s+/i, "")
      .replace(/\bfrom\s+(?:db|database|mongo|mongodb)\b[\s\S]*$/i, "")
      .replace(/\bto\b[\s\S]*$/i, ""),
    ),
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
    status: extractCreateStatus(prompt) || "todo",
    tags: extractTags(prompt),
    source: "agent",
  };
}

function extractNaturalTodoTitle(prompt) {
  const cleaned = cleanText(prompt)
    .replace(/^(?:please\s+)?(?:can you|could you|would you)\s+/i, "")
    .replace(/^(?:i|we)\s+(?:want|need|have)\s+to\s+/i, "")
    .replace(/^(?:i|we)\s+(?:should|must|will)\s+/i, "")
    .replace(/^(?:need|needs|have|has)\s+to\s+/i, "")
    .replace(/^(?:should|must)\s+/i, "")
    .replace(/^(?:remember|dont forget|don't forget)\s+to\s+/i, "")
    .replace(/^(?:todo|task)\s*[:\-]?\s*/i, "")
    .replace(/^(?:please\s+)?/i, "");

  return sanitizeReferenceTarget(removeInstructionFragments(cleaned));
}

function startsWithActionVerb(lowered) {
  return /^(?:buy|call|finish|prepare|schedule|review|fix|write|build|update|send|pay|book|plan|clean|complete|submit|draft|design|test|deploy|refactor|study|learn|practice|create|make|organize)\b/.test(
    lowered,
  );
}

function isLikelyQuestion(lowered) {
  return /^(?:what|why|how|when|where|who|which)\b/.test(lowered);
}

function isNaturalTodoIntent(prompt, lowered) {
  if (isLikelyQuestion(lowered)) {
    return false;
  }

  if (hasTodoNoun(lowered) || hasCreateVerb(lowered) || hasUpdateVerb(lowered) || hasDeleteVerb(lowered)) {
    return true;
  }

  if (
    /^(?:i|we)\s+(?:want|need|have)\s+to\b/.test(lowered) ||
    /^(?:i|we)\s+(?:should|must|will)\b/.test(lowered) ||
    /^(?:need|needs|have|has)\s+to\b/.test(lowered) ||
    /^(?:should|must)\b/.test(lowered) ||
    /^(?:remember|dont forget|don't forget)\s+to\b/.test(lowered) ||
    startsWithActionVerb(lowered)
  ) {
    return Boolean(extractNaturalTodoTitle(prompt));
  }

  return false;
}

function extractNaturalCreatePayload(prompt) {
  const title = extractNaturalTodoTitle(prompt);

  return {
    title,
    details: extractField(prompt, "details|note|notes"),
    purpose:
      extractField(prompt, "purpose|goal") ||
      cleanText(prompt.match(/\bso that\s+(.+)$/i)?.[1]) ||
      cleanText(prompt.match(/\bbecause\s+(.+)$/i)?.[1]),
    priority: extractPriority(prompt) || "medium",
    status: extractCreateStatus(prompt) || "todo",
    tags: extractTags(prompt),
    source: "agent",
  };
}

function extractCreatePayloads(prompt) {
  const sharedFields = {
    details: extractField(prompt, "details|note|notes"),
    purpose:
      extractField(prompt, "purpose|goal") ||
      cleanText(prompt.match(/\bso that\s+(.+)$/i)?.[1]) ||
      cleanText(prompt.match(/\bbecause\s+(.+)$/i)?.[1]),
    priority: extractPriority(prompt) || "medium",
    status: extractCreateStatus(prompt) || "todo",
    tags: extractTags(prompt),
    source: "agent",
  };
  const quotedSegments = extractQuotedSegments(prompt).map(cleanListItem).filter(Boolean);

  if (quotedSegments.length > 1) {
    return quotedSegments.map((title) => ({
      ...sharedFields,
      title,
    }));
  }

  const listBody = stripCreatePrefix(prompt);
  const numberedTitles = extractNumberedTitles(listBody);

  if (numberedTitles.length > 1) {
    return numberedTitles.map((title) => ({
      ...sharedFields,
      title,
    }));
  }

  const delimitedTitles = extractDelimitedTitles(listBody);

  if (delimitedTitles.length > 1) {
    return delimitedTitles.map((title) => ({
      ...sharedFields,
      title,
    }));
  }

  const singlePayload = extractCreatePayload(prompt);

  if (singlePayload.title) {
    return [singlePayload];
  }

  const naturalPayload = extractNaturalCreatePayload(prompt);
  return naturalPayload.title ? [naturalPayload] : [];
}

function extractUpdatePayload(prompt) {
  const quotedSegments = extractQuotedSegments(prompt);
  const hasPriorityInstruction = /\bpriority\b/i.test(prompt);
  const hasStatusUpdateInstruction = hasStatusInstruction(prompt);
  let target =
    quotedSegments[0] ||
    extractTarget(prompt, ["update", "edit", "change", "rename", "mark", "set", "move", "complete", "finish", "reopen"]);
  const updates = {};

  if (!quotedSegments.length) {
    const renameTargetMatch = prompt.match(
      /\b(?:update|edit|change|rename)\b\s+(.+?)\s+\bto\b\s+(.+)/i,
    );

    if (renameTargetMatch && !hasPriorityInstruction && !hasStatusUpdateInstruction) {
      target = sanitizeReferenceTarget(removeInstructionFragments(renameTargetMatch[1]));
    }
  }

  if (quotedSegments.length > 1) {
    updates.title = quotedSegments[1];
  } else {
    const renameMatch = prompt.match(
      /\b(?:update|edit|change|rename)\b[\s\S]*?\bto\b\s+(.+)/i,
    );

    if (renameMatch && !hasPriorityInstruction && !hasStatusUpdateInstruction) {
      const possibleTitle = sanitizeReferenceTarget(removeInstructionFragments(renameMatch[1]));
      const possibleStatus = normalizeStatusValue(possibleTitle);
      const possiblePriority = normalizePriorityValue(possibleTitle);

      if (possibleTitle && !possibleStatus && !possiblePriority) {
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
    return "No todos yet. Ask the agent to create one task or a whole batch, and it will organize the board for you.";
  }

  const inProgress = todos.filter((todo) => todo.status === "in-progress").length;
  const highPriority = todos.filter((todo) => todo.priority === "high").length;
  const nextFocus = todos.find((todo) => todo.status !== "done");

  if (!nextFocus) {
    return "Everything is done. You can use the prompt box to plan the next batch of work.";
  }

  return `${inProgress} item(s) are in progress and ${highPriority} high-priority item(s) need attention. Next focus: "${nextFocus.title}". ${nextFocus.purpose}`;
}

function formatStatusLabel(status) {
  if (status === "in-progress") {
    return "in progress";
  }

  if (status === "done") {
    return "done";
  }

  return "to do";
}

function formatStatusDisplay(status) {
  if (status === "in-progress") {
    return "In Progress";
  }

  if (status === "done") {
    return "Done";
  }

  return "To Do";
}

function formatTodoLine(todo, index) {
  return `${index + 1}. "${todo.title}" - ${formatStatusLabel(todo.status)}, ${todo.priority} priority. Purpose: ${todo.purpose}`;
}

function buildBoardSummary(dashboard) {
  const { total, todo, inProgress, done, highPriority } = dashboard.stats;
  return `You have ${total} todo(s): ${todo} to do, ${inProgress} in progress, ${done} done, and ${highPriority} high priority.`;
}

function buildListMessage(dashboard) {
  if (dashboard.todos.length === 0) {
    return "Your board is empty right now. Try creating one task like \"Create todo: finish CSS\" or a batch like \"Create todos: CSS, JavaScript, HTML\".";
  }

  return `${buildBoardSummary(dashboard)}\n\nCurrent todos:\n${dashboard.todos
    .map((todo, index) => formatTodoLine(todo, index))
    .join("\n")}`;
}

function buildCreateMessage(createdTodos, dashboard) {
  if (createdTodos.length === 1) {
    const todo = createdTodos[0];
    return `Created "${todo.title}". It is now ${formatStatusLabel(todo.status)} with ${todo.priority} priority.\n\n${buildBoardSummary(dashboard)}`;
  }

  return `Created ${createdTodos.length} todos successfully.\n${createdTodos
    .map((todo, index) => formatTodoLine(todo, index))
    .join("\n")}\n\n${buildBoardSummary(dashboard)}`;
}

function buildUpdateMessage(previousTodo, todo, dashboard) {
  const titleChanged = previousTodo.title !== todo.title;
  const statusChanged = previousTodo.status !== todo.status;
  const priorityChanged = previousTodo.priority !== todo.priority;

  if (titleChanged && statusChanged && priorityChanged) {
    return `Updated todo "${previousTodo.title}" to "${todo.title}", set it to ${formatStatusLabel(todo.status)}, and changed priority to ${todo.priority}.\n\n${buildBoardSummary(dashboard)}`;
  }

  if (titleChanged && statusChanged) {
    return `Updated todo "${previousTodo.title}" to "${todo.title}" and set it to ${formatStatusLabel(todo.status)}.\n\n${buildBoardSummary(dashboard)}`;
  }

  if (titleChanged && priorityChanged) {
    return `Updated todo "${previousTodo.title}" to "${todo.title}" and changed priority to ${todo.priority}.\n\n${buildBoardSummary(dashboard)}`;
  }

  if (titleChanged) {
    return `Renamed todo "${previousTodo.title}" to "${todo.title}".\n\n${buildBoardSummary(dashboard)}`;
  }

  if (statusChanged && priorityChanged) {
    return `Updated todo "${todo.title}" to ${formatStatusLabel(todo.status)} with ${todo.priority} priority.\n\n${buildBoardSummary(dashboard)}`;
  }

  if (statusChanged) {
    return `Updated status of "${todo.title}" to ${formatStatusDisplay(todo.status)}.\n\n${buildBoardSummary(dashboard)}`;
  }

  if (priorityChanged) {
    return `Updated todo "${todo.title}" to ${todo.priority} priority.\n\n${buildBoardSummary(dashboard)}`;
  }

  return `Updated todo "${todo.title}".\n\n${buildBoardSummary(dashboard)}`;
}

function buildDeleteMessage(todo, dashboard) {
  return `Deleted "${todo.title}".\n\n${buildBoardSummary(dashboard)}`;
}

function buildBulkDeleteMessage(count, label, dashboard) {
  if (label === "all") {
    return count === 0
      ? `Your board was already empty.\n\n${buildBoardSummary(dashboard)}`
      : `Deleted all ${count} todo(s).\n\n${buildBoardSummary(dashboard)}`;
  }

  if (count === 0) {
    return `There were no ${label} todos to delete.\n\n${buildBoardSummary(dashboard)}`;
  }

  return `Deleted ${count} ${label} todo(s).\n\n${buildBoardSummary(dashboard)}`;
}

function isListIntent(lowered) {
  return (
    /\b(show|list|display|summarize|give|see|view|get|check)\b/.test(lowered) &&
    /\b(todo|todos|task|tasks|board|list)\b/.test(lowered)
  );
}

function isScopeQuestion(prompt, lowered) {
  return !isNaturalTodoIntent(prompt, lowered) && !isUpdateIntent(lowered) && !hasDeleteVerb(lowered);
}

function buildResponse(
  { intent, message, focusTodo = null, suggestions = [], includeInsight = true },
  dashboard,
) {
  return {
    intent,
    message,
    focusTodo,
    todos: dashboard.todos,
    stats: dashboard.stats,
    insight: includeInsight ? buildInsight(dashboard.todos) : "",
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
          'Share a prompt like "create a todo to polish the dashboard", "create todos: css, javascript, html", or "mark \\"Ship landing page\\" done". I also understand requests like "give all todos".',
        includeInsight: false,
        suggestions: [
          'Create "Review backlog" with high priority',
          "Create todos: CSS, JavaScript, HTML",
          "Show all todos",
          'Delete "Old reminder"',
        ],
      },
      dashboard,
    );
  }

  if (isScopeQuestion(safePrompt, lowered)) {
    return buildResponse(
      {
        intent: "guide",
        message:
          'That looks unrelated to todo management. I manage todos only. Try prompts like "show all todos", "create todos: css, javascript, html", "mark javascript in progress", or "delete all todos".',
        includeInsight: false,
        suggestions: [
          "Show all todos",
          "Create todos: CSS, JavaScript, HTML",
          'Mark "javascript" in progress',
          "Delete all todos",
        ],
      },
      dashboard,
    );
  }

  if (isListIntent(lowered) || /\bwhat(?:'s| is)? on\b/.test(lowered)) {
    return buildResponse(
      {
        intent: "list",
        message: buildListMessage(dashboard),
        suggestions: [
          'Create "Prepare sprint review"',
          "Create todos: wireframe, css, js, html",
          'Mark "Prepare sprint review" in progress',
        ],
      },
      dashboard,
    );
  }

  if (hasDeleteVerb(lowered) && hasTodoNoun(lowered)) {
    const bulkFilter = getBulkDeleteFilter(lowered);

    if (bulkFilter && hasAllKeyword(lowered)) {
      const deleteTargets = dashboard.todos.filter((todo) => todo.status === bulkFilter.status);

      for (const todo of deleteTargets) {
        await deleteTodoEntry(todo.id);
      }

      const refreshedDashboard = await getTodoDashboard();

      return buildResponse(
        {
          intent: "delete",
          message: buildBulkDeleteMessage(deleteTargets.length, bulkFilter.label, refreshedDashboard),
        },
        refreshedDashboard,
      );
    }
  }

  if (isDeleteAllIntent(lowered)) {
    const deleteTargets = [...dashboard.todos];

    for (const todo of deleteTargets) {
      await deleteTodoEntry(todo.id);
    }

    const refreshedDashboard = await getTodoDashboard();

    return buildResponse(
      {
        intent: "delete",
        message: buildBulkDeleteMessage(deleteTargets.length, "all", refreshedDashboard),
      },
      refreshedDashboard,
    );
  }

  if (hasDeleteVerb(lowered)) {
    const target = extractTarget(safePrompt, ["delete", "remove", "clear", "erase", "wipe", "purge"]);

    if (!target) {
      return buildResponse(
        {
          intent: "clarify",
          message:
            'Tell me which todo to delete. You can say `delete "Old reminder"` or use a bulk command like `delete all todos`.',
          includeInsight: false,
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
          includeInsight: false,
        },
        dashboard,
      );
    }

    await deleteTodoEntry(matchedTodo.id);
    const refreshedDashboard = await getTodoDashboard();

    return buildResponse(
      {
        intent: "delete",
        message: buildDeleteMessage(matchedTodo, refreshedDashboard),
        focusTodo: matchedTodo,
      },
      refreshedDashboard,
    );
  }

  if (isUpdateIntent(lowered)) {
    const { target, updates } = extractUpdatePayload(safePrompt);
    const promptMatchedTodo = findTodoMentionInPrompt(safePrompt, dashboard.todos);

    if (!target && !promptMatchedTodo) {
      return buildResponse(
        {
          intent: "clarify",
          message:
            'Tell me which todo to update. Example: mark "Plan client demo" done.',
          includeInsight: false,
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
          includeInsight: false,
        },
        dashboard,
      );
    }

    const matchedTodo = promptMatchedTodo || (target ? await findTodoByReference(target) : null);

    if (!matchedTodo) {
      return buildResponse(
        {
          intent: "clarify",
          message: `I couldn't find a todo named "${target}".`,
          includeInsight: false,
        },
        dashboard,
      );
    }

    const updatedTodo = await updateTodoEntry(matchedTodo.id, updates);
    const refreshedDashboard = await getTodoDashboard();

    return buildResponse(
      {
        intent: "update",
        message: buildUpdateMessage(matchedTodo, updatedTodo, refreshedDashboard),
        focusTodo: updatedTodo,
      },
      refreshedDashboard,
    );
  }

  if (isCreateIntent(safePrompt, lowered) || isNaturalTodoIntent(safePrompt, lowered)) {
    const payloads = extractCreatePayloads(safePrompt);

    if (payloads.length === 0) {
      return buildResponse(
        {
          intent: "clarify",
          message:
            'I can create it, but I still need the todo text. Example: create "Finish hero section" with high priority, or create todos: css, javascript, html.',
          includeInsight: false,
        },
        dashboard,
      );
    }

    const createdTodos = [];

    for (const payload of payloads) {
      createdTodos.push(await createTodoEntry(payload));
    }

    const refreshedDashboard = await getTodoDashboard();
    const focusTodo = createdTodos[0] || null;

    return buildResponse(
      {
        intent: "create",
        message: buildCreateMessage(createdTodos, refreshedDashboard),
        focusTodo,
      },
      refreshedDashboard,
    );
  }

  return buildResponse(
    {
      intent: "guide",
      message:
        'I can create, update, delete, and summarize todos from a natural prompt. Try "create a todo to ship onboarding flow", "create todos: css, javascript, html", "show all todos", "give all todos", or "delete all todos".',
      includeInsight: false,
      suggestions: [
        'Create "Record product demo" with high priority',
        "Create todos: first, css, js, html",
        'Mark "Record product demo" done',
        "Show all todos",
      ],
    },
    dashboard,
  );
}
