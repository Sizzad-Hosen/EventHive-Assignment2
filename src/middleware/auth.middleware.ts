import type { RequestHandler } from "express";
import jwt from "jsonwebtoken";
import type {} from "../types/express.js";
import config from "../config/index.js";
import {
  type UserRole,
  isAuthenticatedUser,
} from "../modules/auth/auth.types.js";
import { AppError } from "../utils/appError.js";

const unauthorized = (): AppError => new AppError(401, "Unauthorized");

const extractToken = (authorizationHeader: string | undefined): string | null => {
  if (!authorizationHeader) {
    return null;
  }

  const header = authorizationHeader.trim();

  if (!header) {
    return null;
  }

  const bearerMatch = /^Bearer\s+(.+)$/i.exec(header);
  const token = (bearerMatch?.[1] ?? header).trim();

  if (!token || /\s/.test(token)) {
    return null;
  }

  return token;
};

export const auth: RequestHandler = (req, _res, next) => {
  const token = extractToken(req.headers.authorization);

  if (!token) {
    next(unauthorized());
    return;
  }

  try {
    const decoded = jwt.verify(token, config.jwt_secret, {
      algorithms: ["HS256"],
    });

    if (!isAuthenticatedUser(decoded)) {
      next(unauthorized());
      return;
    }

    req.user = {
      id: decoded.id,
      role: decoded.role,
    };

    next();
  } catch {
    next(unauthorized());
  }
};

export const authorizeRoles = (...roles: UserRole[]): RequestHandler => {
  return (req, _res, next) => {
    if (!req.user) {
      next(unauthorized());
      return;
    }

    if (!roles.includes(req.user.role)) {
      next(new AppError(403, "Forbidden"));
      return;
    }

    next();
  };
};
