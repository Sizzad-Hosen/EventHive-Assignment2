import type { RequestHandler } from "express";
import type { ZodType } from "zod";

import { AppError } from "./appError.js";

export function validateRequest<T>(part: "body" | "params" | "query", schema: ZodType<T>): RequestHandler {
  return (req, _res, next) => {
    const result = schema.safeParse(req[part]);
    if (!result.success) {
      throw new AppError(400, "Validation Error", result.error.issues.map((issue) => ({
        field: issue.path.map(String).join(".") || part,
        message: issue.message,
      })));
    }

    if (part === "body") req.body = result.data;
    next();
  };
}

export function validateBody<T>(schema: ZodType<T>): RequestHandler {
  return validateRequest("body", schema);
}
