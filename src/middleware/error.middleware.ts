import { STATUS_CODES } from "node:http";
import type { ErrorRequestHandler } from "express";

import { AppError } from "../utils/appError.js";

export const errorMiddleware: ErrorRequestHandler = (error: unknown, _req, res, next) => {
  if (res.headersSent) {
    next(error);
    return;
  }

  if (error instanceof AppError) {
    res.status(error.statusCode).json({
      success: false,
      message: error.message,
      ...(error.errors && { errors: error.errors }),
    });
    return;
  }

  if (error instanceof SyntaxError && "type" in error && error.type === "entity.parse.failed") {
    res.status(400).json({
      success: false,
      message: "Validation Error",
      errors: [{ field: "body", message: "Invalid JSON" }],
    });
    return;
  }

  const status = error instanceof Error && "status" in error ? error.status : undefined;
  if (typeof status === "number" && Number.isInteger(status) && status >= 400 && status < 500) {
    res.status(status).json({ success: false, message: STATUS_CODES[status] ?? "Request failed" });
    return;
  }

  console.error("Unhandled API error:", error);
  res.status(500).json({ success: false, message: "Internal Server Error" });
};
