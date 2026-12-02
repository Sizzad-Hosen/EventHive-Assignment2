import jwt from "jsonwebtoken";

import config from "../config/index.js";
import type { AuthenticatedUser } from "../modules/auth/auth.types.js";

export function createToken(jwtPayload: AuthenticatedUser): string {
  return jwt.sign(jwtPayload, config.jwt_secret, {
    algorithm: "HS256",
    expiresIn: config.jwt_expires_in,
  });
}
