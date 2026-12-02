import type { RequestHandler } from "express";
import type { ZodType } from "zod";

import { AppError } from "./appError.js";

export function validateBody<T>(schema: ZodType<T>): RequestHandler {
  return (req, _res, next) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      throw new AppError(400, "Validation Error", result.error.issues.map((issue) => ({
        field: issue.path.map(String).join(".") || "body",
        message: issue.message,
      })));
    }

    req.body = result.data;
    next();
  };
}
