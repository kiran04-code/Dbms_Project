import { Todo } from "../models/Todo.js";

function serializeTodo(todo) {
  if (!todo) {
    return null;
  }

  const source = typeof todo.toObject === "function" ? todo.toObject() : todo;

  return {
    id: String(source._id),
    title: source.title,
    details: source.details || "",
    purpose: source.purpose || "",
    status: source.status,
    priority: source.priority,
    tags: Array.isArray(source.tags) ? source.tags : [],
    source: source.source || "manual",
    createdAt: source.createdAt,
    updatedAt: source.updatedAt,
  };
}

export const mongoTodoStore = {
  async getAll() {
    const todos = await Todo.find().sort({ updatedAt: -1 }).lean();
    return todos.map(serializeTodo);
  },

  async create(payload) {
    const todo = await Todo.create(payload);
    return serializeTodo(todo);
  },

  async update(id, updates) {
    const todo = await Todo.findByIdAndUpdate(id, updates, {
      new: true,
      runValidators: true,
    });

    return serializeTodo(todo);
  },

  async delete(id) {
    const todo = await Todo.findByIdAndDelete(id);
    return serializeTodo(todo);
  },

  async findById(id) {
    const todo = await Todo.findById(id);
    return serializeTodo(todo);
  },
};
