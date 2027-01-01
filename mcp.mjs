import { McpServer } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { z } from "zod";
import { brief } from "./engine.mjs";
import { stocks, overview } from "./public/market.mjs";
export function reader(port = Number(process.env.PORT || 4371)) {
  const server = new McpServer({ name: "seeberg-terminal-demo", version: "0.20.0" });
  const tool = (name, description, schema, fn) =>
    server.registerTool(
      name,
      {
        description,
        inputSchema: schema,
        annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
      },
      async (args) => {
        const res = await fetch("http://127.0.0.1:" + port + "/desk", {
          redirect: "error",
          headers: { "X-Terminal": "read" },
          signal: AbortSignal.timeout(3000),
        });
        if (!res.ok) throw Error("Starta terminalen.");
        const data = { synthetic: true, amountUnit: "SEK öre", ...fn(await res.json(), args) };
        return { content: [{ type: "text", text: JSON.stringify(data) }], structuredContent: data };
      },
    );
  tool("demo_portfolio", "Fiktiva positioner och vikter. Aldrig bankdata.", z.strictObject({}), (d) =>
    overview(d.accounts, d.t),
  );
  tool(
    "demo_market",
    "Syntetisk orderbok för en övningsaktie.",
    z.strictObject({ id: z.enum(stocks.map((s) => s.id)) }),
    (d, a) => brief(d, a.id),
  );
  tool("demo_session", "Senaste fiktiva dagspasset och larm.", z.strictObject({}), (d) => ({
    pass: d.pass,
    alerts: d.alerts,
  }));
  return server;
}
if (import.meta.main) serveStdio(() => reader());
