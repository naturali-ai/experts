/** Whether an address may sign in; `null`, no verified address, only with no list. */
export type Admits = (email: string | null) => boolean;

const normalize = (email: string): string => email.trim().toLowerCase();

/** `signIn.allowedEmails` as a check: every address without a list, only the listed with one. */
export const createAdmits = (allowedEmails: string[] | undefined): Admits => {
  if (allowedEmails === undefined) return () => true;
  const allowed = new Set(allowedEmails.map(normalize));
  return (email) => email !== null && allowed.has(normalize(email));
};
