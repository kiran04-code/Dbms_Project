import { useEffect, useMemo, useState } from "react";

const emptyForm = {
  title: "",
  purpose: "",
  details: "",
  status: "todo",
  priority: "medium",
  tags: "",
};

const quickPrompts = [
  'Create "Prepare product demo" with high priority',
  "Show all todos",
  'Mark "Prepare product demo" in progress',
  'Delete "Prepare product demo"',
];

function formatStatus(value) {
  if (value === "in-progress") {
    return "In Progress";
  }

  if (value === "done") {
    return "Done";
  }

  return "To Do";
}

function formatDate(value) {
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

async function request(path, options = {}) {
  const response = await fetch(path, {
    headers: {
      "Content-Type": "application/json",
    },
    ...options,
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.message || "Request failed.");
  }

  return data;
}

function getInitialMessages() {
  return [
    {
      id: "assistant-welcome",
      role: "assistant",
      content:
        'Ask me to create, edit, delete, or summarize todos. I will keep the board updated and explain the purpose of each task.',
    },
  ];
}

function mapTodoToForm(todo) {
  return {
    title: todo.title,
    purpose: todo.purpose,
    details: todo.details,
    status: todo.status,
    priority: todo.priority,
    tags: todo.tags.join(", "),
  };
}

export default function App() {
  const [todos, setTodos] = useState([]);
  const [stats, setStats] = useState({
    total: 0,
    todo: 0,
    inProgress: 0,
    done: 0,
    highPriority: 0,
  });
  const [databaseState, setDatabaseState] = useState({
    mode: "memory-fallback",
    connected: false,
  });
  const [messages, setMessages] = useState(getInitialMessages);
  const [prompt, setPrompt] = useState("");
  const [editor, setEditor] = useState(emptyForm);
  const [selectedTodoId, setSelectedTodoId] = useState("");
  const [isBoardLoading, setIsBoardLoading] = useState(true);
  const [isAgentBusy, setIsAgentBusy] = useState(false);
  const [isEditorBusy, setIsEditorBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  async function refreshBoard() {
    const data = await request("/api/todos");
    setTodos(data.todos);
    setStats(data.stats);
    setDatabaseState(data.dataSource);
  }

  useEffect(() => {
    async function loadBoard() {
      try {
        await refreshBoard();
      } catch (error) {
        setErrorMessage(error.message);
      } finally {
        setIsBoardLoading(false);
      }
    }

    loadBoard();
  }, []);

  const selectedTodo = useMemo(
    () => todos.find((todo) => todo.id === selectedTodoId) || null,
    [selectedTodoId, todos],
  );

  async function handlePromptSubmit(event) {
    event.preventDefault();

    const safePrompt = prompt.trim();

    if (!safePrompt) {
      return;
    }

    setIsAgentBusy(true);
    setErrorMessage("");
    setMessages((current) => [
      ...current,
      {
        id: crypto.randomUUID(),
        role: "user",
        content: safePrompt,
      },
    ]);
    setPrompt("");

    try {
      const data = await request("/api/agent", {
        method: "POST",
        body: JSON.stringify({ prompt: safePrompt }),
      });

      setTodos(data.todos);
      setStats(data.stats);
      setDatabaseState(data.dataSource);
      setMessages((current) => [
        ...current,
        {
          id: crypto.randomUUID(),
          role: "assistant",
          content: data.message,
          insight: data.insight,
          intent: data.intent,
        },
      ]);

      if (data.focusTodo) {
        setSelectedTodoId(data.focusTodo.id);
        setEditor(mapTodoToForm(data.focusTodo));
      }
    } catch (error) {
      setErrorMessage(error.message);
    } finally {
      setIsAgentBusy(false);
    }
  }

  async function handleEditorSubmit(event) {
    event.preventDefault();
    setIsEditorBusy(true);
    setErrorMessage("");

    try {
      const payload = {
        ...editor,
        tags: editor.tags,
      };

      const data = selectedTodo
        ? await request(`/api/todos/${selectedTodo.id}`, {
            method: "PUT",
            body: JSON.stringify(payload),
          })
        : await request("/api/todos", {
            method: "POST",
            body: JSON.stringify(payload),
          });

      setTodos(data.todos);
      setStats(data.stats);
      setDatabaseState(data.dataSource);
      setMessages((current) => [
        ...current,
        {
          id: crypto.randomUUID(),
          role: "assistant",
          content: data.message,
        },
      ]);
      setSelectedTodoId(data.todo.id);
      setEditor(mapTodoToForm(data.todo));
    } catch (error) {
      setErrorMessage(error.message);
    } finally {
      setIsEditorBusy(false);
    }
  }

  async function handleDelete(todoId) {
    setErrorMessage("");

    try {
      const data = await request(`/api/todos/${todoId}`, {
        method: "DELETE",
      });

      setTodos(data.todos);
      setStats(data.stats);
      setDatabaseState(data.dataSource);
      setMessages((current) => [
        ...current,
        {
          id: crypto.randomUUID(),
          role: "assistant",
          content: data.message,
        },
      ]);

      if (selectedTodoId === todoId) {
        setSelectedTodoId("");
        setEditor(emptyForm);
      }
    } catch (error) {
      setErrorMessage(error.message);
    }
  }

  function handleSelect(todo) {
    setSelectedTodoId(todo.id);
    setEditor(mapTodoToForm(todo));
  }

  function handleCreateFresh() {
    setSelectedTodoId("");
    setEditor(emptyForm);
  }

  const openTodos = todos.filter((todo) => todo.status !== "done");

  return (
    <div className="app-shell">
      <div className="ambient ambient-one" />
      <div className="ambient ambient-two" />

      <main className="layout">
        <section className="hero panel">
          <div>
            <p className="eyebrow">AI Todo Workspace</p>
            <h1>Prompt-driven todo CRUD with a live agent and a polished board.</h1>
            <p className="hero-copy">
              Create, edit, delete, and review todos from chat prompts or the editor.
              Each task includes a purpose so the UI stays useful, not just full.
            </p>
          </div>

          <div className="hero-meta">
            <span className={`badge ${databaseState.connected ? "badge-live" : "badge-fallback"}`}>
              {databaseState.connected ? "MongoDB Connected" : "Memory Fallback Active"}
            </span>
            <p>{databaseState.uri}</p>
          </div>
        </section>

        <section className="stats-grid">
          <article className="stat-card panel">
            <span>Total</span>
            <strong>{stats.total}</strong>
            <p>All tracked todos</p>
          </article>
          <article className="stat-card panel">
            <span>Open</span>
            <strong>{stats.todo}</strong>
            <p>Queued for action</p>
          </article>
          <article className="stat-card panel">
            <span>In Progress</span>
            <strong>{stats.inProgress}</strong>
            <p>Being worked on now</p>
          </article>
          <article className="stat-card panel">
            <span>High Priority</span>
            <strong>{stats.highPriority}</strong>
            <p>Needs the fastest attention</p>
          </article>
        </section>

        {errorMessage ? <div className="error-banner">{errorMessage}</div> : null}

        <section className="workspace">
          <div className="board-column">
            <div className="panel section-head">
              <div>
                <p className="eyebrow">Mission Board</p>
                <h2>Todos and their purpose</h2>
              </div>
              <button type="button" className="ghost-button" onClick={handleCreateFresh}>
                New Todo
              </button>
            </div>

            <div className="todo-grid">
              {isBoardLoading ? (
                <div className="panel empty-state">Loading your workspace...</div>
              ) : todos.length === 0 ? (
                <div className="panel empty-state">
                  No todos yet. Use the agent prompt or the editor to create your first task.
                </div>
              ) : (
                todos.map((todo) => (
                  <article
                    key={todo.id}
                    className={`todo-card panel ${selectedTodoId === todo.id ? "todo-card-active" : ""}`}
                    onClick={() => handleSelect(todo)}
                  >
                    <div className="todo-topline">
                      <span className={`pill pill-${todo.status}`}>{formatStatus(todo.status)}</span>
                      <span className={`pill pill-priority-${todo.priority}`}>{todo.priority}</span>
                    </div>

                    <h3>{todo.title}</h3>
                    <p className="purpose">{todo.purpose}</p>
                    <p className="details">{todo.details || "No extra details yet."}</p>

                    <div className="tag-row">
                      {todo.tags.length > 0 ? (
                        todo.tags.map((tag) => (
                          <span key={`${todo.id}-${tag}`} className="tag">
                            #{tag}
                          </span>
                        ))
                      ) : (
                        <span className="tag muted-tag">No tags</span>
                      )}
                    </div>

                    <div className="todo-footer">
                      <span>Updated {formatDate(todo.updatedAt)}</span>
                      <div className="todo-actions">
                        <button
                          type="button"
                          className="mini-button"
                          onClick={(event) => {
                            event.stopPropagation();
                            handleSelect(todo);
                          }}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className="mini-button mini-button-danger"
                          onClick={(event) => {
                            event.stopPropagation();
                            handleDelete(todo.id);
                          }}
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  </article>
                ))
              )}
            </div>
          </div>

          <div className="side-column">
            <section className="panel chat-panel">
              <div className="section-head compact">
                <div>
                  <p className="eyebrow">Agent Console</p>
                  <h2>Control the board with prompts</h2>
                </div>
              </div>

              <div className="quick-prompts">
                {quickPrompts.map((item) => (
                  <button
                    key={item}
                    type="button"
                    className="prompt-chip"
                    onClick={() => setPrompt(item)}
                  >
                    {item}
                  </button>
                ))}
              </div>

              <div className="chat-stream">
                {messages.map((message) => (
                  <article
                    key={message.id}
                    className={`message ${message.role === "assistant" ? "assistant" : "user"}`}
                  >
                    <span className="message-role">
                      {message.role === "assistant" ? "Agent" : "You"}
                    </span>
                    <p>{message.content}</p>
                    {message.insight ? <small>{message.insight}</small> : null}
                  </article>
                ))}
              </div>

              <form className="chat-form" onSubmit={handlePromptSubmit}>
                <textarea
                  value={prompt}
                  onChange={(event) => setPrompt(event.target.value)}
                  placeholder='Try: create "Finish React landing page" with high priority'
                  rows={4}
                />
                <button type="submit" className="primary-button" disabled={isAgentBusy}>
                  {isAgentBusy ? "Agent Working..." : "Send Prompt"}
                </button>
              </form>
            </section>

            <section className="panel editor-panel">
              <div className="section-head compact">
                <div>
                  <p className="eyebrow">Todo Editor</p>
                  <h2>{selectedTodo ? "Edit selected todo" : "Create a new todo"}</h2>
                </div>
              </div>

              <form className="editor-form" onSubmit={handleEditorSubmit}>
                <label>
                  <span>Title</span>
                  <input
                    value={editor.title}
                    onChange={(event) =>
                      setEditor((current) => ({ ...current, title: event.target.value }))
                    }
                    placeholder="Launch the new onboarding flow"
                    required
                  />
                </label>

                <label>
                  <span>Purpose</span>
                  <input
                    value={editor.purpose}
                    onChange={(event) =>
                      setEditor((current) => ({ ...current, purpose: event.target.value }))
                    }
                    placeholder="Why this todo matters"
                  />
                </label>

                <label>
                  <span>Details</span>
                  <textarea
                    value={editor.details}
                    onChange={(event) =>
                      setEditor((current) => ({ ...current, details: event.target.value }))
                    }
                    rows={4}
                    placeholder="Helpful context, next steps, or notes"
                  />
                </label>

                <div className="editor-row">
                  <label>
                    <span>Status</span>
                    <select
                      value={editor.status}
                      onChange={(event) =>
                        setEditor((current) => ({ ...current, status: event.target.value }))
                      }
                    >
                      <option value="todo">To Do</option>
                      <option value="in-progress">In Progress</option>
                      <option value="done">Done</option>
                    </select>
                  </label>

                  <label>
                    <span>Priority</span>
                    <select
                      value={editor.priority}
                      onChange={(event) =>
                        setEditor((current) => ({ ...current, priority: event.target.value }))
                      }
                    >
                      <option value="low">Low</option>
                      <option value="medium">Medium</option>
                      <option value="high">High</option>
                    </select>
                  </label>
                </div>

                <label>
                  <span>Tags</span>
                  <input
                    value={editor.tags}
                    onChange={(event) =>
                      setEditor((current) => ({ ...current, tags: event.target.value }))
                    }
                    placeholder="design, react, launch"
                  />
                </label>

                <div className="editor-actions">
                  <button type="submit" className="primary-button" disabled={isEditorBusy}>
                    {isEditorBusy
                      ? "Saving..."
                      : selectedTodo
                        ? "Save Changes"
                        : "Create Todo"}
                  </button>
                  <button type="button" className="ghost-button" onClick={handleCreateFresh}>
                    Reset
                  </button>
                </div>
              </form>

              <div className="focus-panel">
                <p className="eyebrow">Current Focus</p>
                <h3>{openTodos[0]?.title || "All clear"}</h3>
                <p>
                  {openTodos[0]?.purpose ||
                    "Create a task to see the next recommended focus here."}
                </p>
              </div>
            </section>
          </div>
        </section>
      </main>
    </div>
  );
}
