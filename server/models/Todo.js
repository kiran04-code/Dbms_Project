import mongoose from "mongoose";

const todoSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: true,
      trim: true,
    },
    details: {
      type: String,
      default: "",
      trim: true,
    },
    purpose: {
      type: String,
      default: "",
      trim: true,
    },
    status: {
      type: String,
      enum: ["todo", "in-progress", "done"],
      default: "todo",
    },
    priority: {
      type: String,
      enum: ["low", "medium", "high"],
      default: "medium",
    },
    tags: {
      type: [String],
      default: [],
    },
    source: {
      type: String,
      enum: ["manual", "agent"],
      default: "manual",
    },
  },
  {
    timestamps: true,
  },
);

export const Todo =
  mongoose.models.Todo || mongoose.model("Todo", todoSchema, "todos");
