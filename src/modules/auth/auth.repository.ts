import { pool } from "../../config/db.js";
import type { PublicUser, RegisteredUser } from "./auth.types.js";
import type { SignupInput } from "./auth.validation.js";

type UserCredentials = PublicUser & {
  password: string;
};

export async function createUser(user: SignupInput): Promise<RegisteredUser | undefined> {
  const { rows } = await pool.query<RegisteredUser>(
    `INSERT INTO users (name, email, password, role)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (email) DO NOTHING
     RETURNING id, name, email, role, created_at, updated_at`,
    [user.name, user.email, user.password, user.role],
  );
  return rows[0];
}

export async function findUserByEmail(email: string): Promise<UserCredentials | undefined> {
  const { rows } = await pool.query<UserCredentials>(
    "SELECT id, name, email, role, password FROM users WHERE email = $1",
    [email],
  );
  return rows[0];
}
