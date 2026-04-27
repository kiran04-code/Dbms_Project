import "dotenv/config";
import cors from "cors";
import express from "express";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { connectDatabase, getDatabaseState } from "./server/config/database.js";
import {
  createTodoEntry,
  deleteTodoEntry,
  getTodoDashboard,
  updateTodoEntry,
} from "./server/services/todoService.js";
import { runTodoAgent } from "./server/services/todoAgent.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const distPath = path.join(__dirname, "dist");

await connectDatabase();

const app = express();
const port = Number(process.env.PORT || 4000);

app.use(
  cors({
    origin: process.env.CLIENT_URL || "http://localhost:5173",
    credentials: true,
  }),
);
app.use(express.json());

app.get("/api/health", (_request, response) => {
  response.json({
    ok: true,
    database: getDatabaseState(),
  });
});

app.get("/api/todos", async (_request, response, next) => {
  try {
    const dashboard = await getTodoDashboard();
    response.json({
      ...dashboard,
      dataSource: getDatabaseState(),
    });
  } catch (error) {
    next(error);
  }
});

app.post("/api/todos", async (request, response, next) => {
  try {
    const todo = await createTodoEntry({
      ...request.body,
      source: request.body?.source || "manual",
    });
    const dashboard = await getTodoDashboard();

    response.status(201).json({
      message: `Created "${todo.title}".`,
      todo,
      ...dashboard,
      dataSource: getDatabaseState(),
    });
  } catch (error) {
    next(error);
  }
});

app.put("/api/todos/:id", async (request, response, next) => {
  try {
    const todo = await updateTodoEntry(request.params.id, request.body);
    const dashboard = await getTodoDashboard();

    response.json({
      message: `Updated "${todo.title}".`,
      todo,
      ...dashboard,
      dataSource: getDatabaseState(),
    });
  } catch (error) {
    next(error);
  }
});

app.delete("/api/todos/:id", async (request, response, next) => {
  try {
    const todo = await deleteTodoEntry(request.params.id);
    const dashboard = await getTodoDashboard();

    response.json({
      message: `Deleted "${todo.title}".`,
      todo,
      ...dashboard,
      dataSource: getDatabaseState(),
    });
  } catch (error) {
    next(error);
  }
});

app.post("/api/agent", async (request, response, next) => {
  try {
    const result = await runTodoAgent(request.body?.prompt || "");
    response.json(result);
  } catch (error) {
    next(error);
  }
});

if (fs.existsSync(distPath)) {
  app.use(express.static(distPath));

  app.use((request, response, next) => {
    if (!request.path.startsWith("/api") && request.method === "GET") {
      response.sendFile(path.join(distPath, "index.html"));
      return;
    }

    next();
  });
}

app.use((error, _request, response, _next) => {
  console.error(error);

  response.status(error.statusCode || 500).json({
    message: error.message || "Something went wrong while handling the request.",
  });
});

app.listen(port, () => {
  const databaseState = getDatabaseState();
  console.log(
    `AI Todo Agent server running on http://localhost:${port} using ${databaseState.mode}.`,
  );
});
