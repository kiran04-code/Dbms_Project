import mongoose from "mongoose";
import { memoryTodoStore } from "../store/inMemoryTodoStore.js";
import { mongoTodoStore } from "../store/mongoTodoStore.js";

const fallbackUri = "mongodb://127.0.0.1:27017/aiAgentTodos";

let activeStore = memoryTodoStore;
let databaseState = {
  mode: "memory-fallback",
  connected: false,
  uri: process.env.MONGODB_URI || fallbackUri,
  reason: "MongoDB connection not attempted yet.",
};

export async function connectDatabase() {
  const mongoUri = process.env.MONGODB_URI || fallbackUri;

  try {
    await mongoose.connect(mongoUri, {
      serverSelectionTimeoutMS: 2500,
    });

    activeStore = mongoTodoStore;
    databaseState = {
      mode: "mongodb",
      connected: true,
      uri: mongoUri,
      reason: "Connected successfully.",
    };
  } catch (error) {
    activeStore = memoryTodoStore;
    databaseState = {
      mode: "memory-fallback",
      connected: false,
      uri: mongoUri,
      reason: error.message,
    };

    console.warn(
      "MongoDB connection failed. Using the in-memory store until a real database is available.",
    );
  }
}

export function getDatabaseState() {
  return databaseState;
}

export function getTodoStore() {
  return activeStore;
}
