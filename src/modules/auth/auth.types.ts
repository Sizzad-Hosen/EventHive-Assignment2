export const userRoles = ["attendee", "organizer"] as const;

export type UserRole = (typeof userRoles)[number];

export type AuthenticatedUser = {
  id: number;
  role: UserRole;
};

export function isAuthenticatedUser(value: unknown): value is AuthenticatedUser {
  if (typeof value !== "object" || value === null || !("id" in value) || !("role" in value)) {
    return false;
  }

  return (
    typeof value.id === "number" &&
    Number.isSafeInteger(value.id) &&
    value.id > 0 &&
    (value.role === "attendee" || value.role === "organizer")
  );
}

export type PublicUser = AuthenticatedUser & {
  name: string;
  email: string;
};

export type RegisteredUser = PublicUser & {
  created_at: Date;
  updated_at: Date;
};
