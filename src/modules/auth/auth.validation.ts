import { z } from "zod";

import { userRoles } from "./auth.types.js";

const email = z.string().trim().pipe(z.email());
const password = z.string().min(1, "Password is required").refine(
  (value) => Buffer.byteLength(value, "utf8") <= 72,
  "Password must be at most 72 bytes",
);

export const loginBody = z.object({ email, password });

export const signupBody = loginBody.extend({
  name: z.string().trim().min(1, "Name is required"),
  role: z.enum(userRoles).default("attendee"),
});

export type LoginInput = z.infer<typeof loginBody>;
export type SignupInput = z.infer<typeof signupBody>;
