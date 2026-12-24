/** The wire shapes of the handler's `mcp` routes, read by the browser. */

/** An MCP client the person connected to the Expert's MCP server. */
export type McpClientView = {
  id: string;
  /** The name the client registered with; `null` when it gave none. */
  name: string | null;
  connected_at: string | null;
  /** `null` before its first request. */
  last_used_at: string | null;
};

/** A tool the Expert's MCP server serves beside the session operations. */
export type McpToolView = {
  /** The name MCP clients see. */
  name: string;
  description: string | null;
};

/** The Expert's MCP server, as the signed-in person reaches it. */
export type McpView = {
  url: string;
  title: string | null;
  /** The session operations it serves, by their API names. */
  actions: string[];
  /** The project's tools it serves beside them; empty for none. */
  tools: McpToolView[];
  clients: McpClientView[];
};

/** An MCP client asking to connect to the Expert's MCP server as the person. */
export type McpConsentView = {
  id: string;
  /** The name the client registered with, which anyone may choose; `null` when it gave none. */
  client_name: string | null;
  /** Where the answer goes: the client's own host, the fact to show. */
  redirect_host: string;
  /** The session operations the client may call, by their API names. */
  actions: string[];
  /** The project's tools the client may call beside them. */
  tools: McpToolView[];
  /** Whether the person may connect it to every profile they own, later ones included. */
  all_profiles: boolean;
  expires_at: string;
};
