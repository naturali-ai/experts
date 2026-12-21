/** The wire shapes of the handler's `profiles` routes, read by the browser. */

/** An account at a provider a profile's actor holds as a sign-in identity. */
export type ProfileAccountView = { provider: string; account_id: string };

/** One of the actors a signed-in person works as. */
export type ProfileView = {
  id: string;
  name: string | null;
  /** The person's own actor, their first profile. */
  primary: boolean;
  accounts: ProfileAccountView[];
};

export type ProfilesView = {
  profiles: ProfileView[];
  /** The profile the data routes, accounts, services and the MCP consent act for. */
  active_id: string;
  /** How many profiles a person may hold, their own included. */
  max: number;
};
