import bcrypt from "bcrypt";

import { AppError } from "../../utils/appError.js";
import { createToken } from "../../utils/createToken.js";
import { createUser, findUserByEmail } from "./auth.repository.js";
import type { AuthenticatedUser } from "./auth.types.js";
import type { LoginInput, SignupInput } from "./auth.validation.js";

const register = async (input: SignupInput) => {
  const passwordHash = await bcrypt.hash(input.password, 10);
  const user = await createUser({ ...input, password: passwordHash });
  if (!user) {
    throw new AppError(409, "Email already registered");
  }
  return user;
};

const login = async ({ email, password }: LoginInput) => {
  const user = await findUserByEmail(email);
  if (!user || !(await bcrypt.compare(password, user.password))) {
    throw new AppError(401, "Invalid email or password");
  }

  const { id, name, role } = user;
  const jwtPayload: AuthenticatedUser = { id, role };
  const token = createToken(jwtPayload);
  return { token, user: { id, name, email: user.email, role } };
};

export const authService = { register, login };
