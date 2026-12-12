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

/** The Expert's MCP server, as the signed-in person reaches it. */
export type McpView = {
  url: string;
  title: string | null;
  /** The session operations it serves, by their API names. */
  actions: string[];
  clients: McpClientView[];
};
