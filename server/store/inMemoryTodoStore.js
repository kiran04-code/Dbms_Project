import { randomUUID } from "node:crypto";

const todos = [];

function cloneTodo(todo) {
  return {
    ...todo,
    tags: [...todo.tags],
  };
}

export const memoryTodoStore = {
  async getAll() {
    return todos.map(cloneTodo);
  },

  async create(payload) {
    const now = new Date().toISOString();
    const todo = {
      id: randomUUID(),
      ...payload,
      createdAt: now,
      updatedAt: now,
    };

    todos.push(todo);
    return cloneTodo(todo);
  },

  async update(id, updates) {
    const index = todos.findIndex((todo) => todo.id === id);

    if (index === -1) {
      return null;
    }

    todos[index] = {
      ...todos[index],
      ...updates,
      tags: updates.tags ? [...updates.tags] : [...todos[index].tags],
      updatedAt: new Date().toISOString(),
    };

    return cloneTodo(todos[index]);
  },

  async delete(id) {
    const index = todos.findIndex((todo) => todo.id === id);

    if (index === -1) {
      return null;
    }

    const [deleted] = todos.splice(index, 1);
    return cloneTodo(deleted);
  },

  async findById(id) {
    const todo = todos.find((item) => item.id === id);
    return todo ? cloneTodo(todo) : null;
  },
};
