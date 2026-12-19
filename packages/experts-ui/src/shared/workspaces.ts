/** The wire shapes of the handler's `workspaces` routes, read by the browser. */

/** An account at a provider a workspace's actor holds as a sign-in identity. */
export type WorkspaceAccountView = { provider: string; account_id: string };

/** One of the actors a signed-in person works as. */
export type WorkspaceView = {
  id: string;
  name: string | null;
  /** The person's own actor, their first workspace. */
  primary: boolean;
  accounts: WorkspaceAccountView[];
};

export type WorkspacesView = {
  workspaces: WorkspaceView[];
  /** The workspace the data routes, accounts, services and the MCP consent act for. */
  active_id: string;
  /** How many workspaces a person may hold, their own included. */
  max: number;
};
