// Patina's tools for the built-in agent: the same MCP server that Claude Code and other agents get, connected in
// the same process. So the rules that the tools enforce hold here too (#33).
import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { type Checked, type Core, createServer } from "@patina/mcp";
import type { Image, ToolSpec } from "./model.ts";

export type ToolResult = { text: string; isError: boolean; images: Image[] };

export type Tools = {
  specs: ToolSpec[];
  /** The server's own instructions, which describe the design loop. */
  instructions: string;
  call(name: string, input: Record<string, unknown>, signal: AbortSignal): Promise<ToolResult>;
  close(): Promise<void>;
};

/**
 * Starts Patina's MCP server on `core` and connects to it. `onChecked` sees each finished check as the worker gave
 * it, so that code, not the model's words, follows the progress.
 */
export async function openTools(project: string, core: Core, onChecked: (checked: Checked) => void): Promise<Tools> {
  const observed: Core = {
    build: (...args) => core.build(...args),
    compare: (...args) => core.compare(...args),
    estimate: (...args) => core.estimate(...args),
    render: (...args) => core.render(...args),
    async check(...args) {
      const result = await core.check(...args);
      if (result.ok) onChecked(result);
      return result;
    },
  };
  const [ours, theirs] = InMemoryTransport.createLinkedPair();
  const server = createServer({ project, core: observed });
  await server.connect(theirs);
  const client = new Client({ name: "patina-agent", version: "0.0.0" });
  await client.connect(ours);
  const { tools } = await client.listTools();
  return {
    specs: tools.map((tool) => ({
      name: tool.name,
      description: tool.description ?? "",
      inputSchema: tool.inputSchema as Record<string, unknown>,
    })),
    instructions: client.getInstructions() ?? "",
    async call(name, input, signal) {
      try {
        const result = await client.callTool({ name, arguments: input }, { signal });
        const content = (result.content ?? []) as { type: string; text?: string; data?: string; mimeType?: string }[];
        return {
          text: content
            .filter((it) => it.type === "text")
            .map((it) => it.text ?? "")
            .join("\n"),
          isError: result.isError === true,
          images: content
            .filter((it) => it.type === "image" && it.data && it.mimeType)
            .map((it) => ({ mediaType: it.mimeType as string, base64: it.data as string })),
        };
      } catch (error) {
        // An unknown tool, or input that doesn't fit its schema. The model is told, and the loop goes on.
        return { text: error instanceof Error ? error.message : String(error), isError: true, images: [] };
      }
    },
    async close() {
      await client.close();
      await server.close();
    },
  };
}
