/** Rules for account details, checked in the browser and again by the database. */
export const USERNAME_RULE = /^[A-Za-z0-9_]{3,20}$/;
export const DISPLAY_NAME_MAX = 24;
export const PASSWORD_MIN = 8;

export function usernameProblem(name: string): string | null {
  if (name.length < 3) return "At least 3 characters";
  if (name.length > 20) return "At most 20 characters";
  if (!USERNAME_RULE.test(name)) return "Letters, numbers and _ only";
  return null;
}

export function passwordProblem(pw: string): string | null {
  if (pw.length < PASSWORD_MIN) return `At least ${PASSWORD_MIN} characters`;
  if (!/[A-Za-z]/.test(pw) || !/[0-9]/.test(pw)) return "Use letters and numbers";
  return null;
}

export function emailProblem(email: string): string | null {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ? null : "Enter a valid email";
}

/** Display names: printable, trimmed, not too long. */
export function cleanDisplayName(name: string): string {
  return name.replace(/[\u0000-\u001f\u007f<>]/g, "").trim().slice(0, DISPLAY_NAME_MAX);
}
