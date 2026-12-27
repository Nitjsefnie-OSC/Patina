// Serves the tools over standard input and output, which is how Claude Code and most agents start an MCP server.
import type { McpServer, Transport } from "@modelcontextprotocol/server";
import { StdioServerTransport, serveStdio as serve } from "@modelcontextprotocol/server/stdio";

/**
 * Passes everything through to `inner`, and settles `closed` when the connection ends. The SDK takes over the
 * transport's `onclose`, so the transport given to it can't be watched directly.
 */
export function watchClose(inner: Transport): { transport: Transport; closed: Promise<void> } {
  let done = () => {};
  const closed = new Promise<void>((resolve) => {
    done = resolve;
  });
  const transport: Transport = {
    start: () => inner.start(),
    send: (message, options) => inner.send(message, options),
    close: () => inner.close(),
  };
  inner.onmessage = (message, extra) => transport.onmessage?.(message, extra);
  inner.onerror = (error) => transport.onerror?.(error);
  inner.onclose = () => {
    transport.onclose?.();
    done();
  };
  return { transport, closed };
}

/**
 * Serves until the client closes standard input. Nothing else may write to standard output meanwhile, because every
 * line there is read as a message.
 */
export async function serveStdio(factory: () => McpServer, transport: Transport = new StdioServerTransport()) {
  const watched = watchClose(transport);
  serve(factory, {
    transport: watched.transport,
    onerror: (error) => console.error(`Patina's MCP server: ${error.message}`),
  });
  await watched.closed;
}
