#!/usr/bin/env node
// Finance MCP server over Streamable HTTP, so AgntID's runtime can mount it by URL.
// One shared ledger across requests; stateless MCP transport per request.
import http from 'node:http';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { buildFinanceServer } from './financeServer.js';
import { createLedger } from './ledger.js';

const PORT = Number(process.env.PORT || 9100);
const HOST = process.env.HOST || '0.0.0.0';
let ledger = createLedger();

const server = http.createServer(async (req, res) => {
  if (req.url === '/health') return res.end('ok');
  if (req.url === '/reset' && req.method === 'POST') { ledger = createLedger(); return res.end('reset'); }
  if (!req.url.startsWith('/mcp')) { res.statusCode = 404; return res.end(); }
  let body = '';
  for await (const chunk of req) body += chunk;
  const mcp = buildFinanceServer(ledger);
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  res.on('close', () => { transport.close(); mcp.close(); });
  try {
    await mcp.connect(transport);
    await transport.handleRequest(req, res, body ? JSON.parse(body) : undefined);
  } catch (err) {
    if (!res.headersSent) { res.statusCode = 400; res.end(JSON.stringify({ error: err.message })); }
  }
});
server.listen(PORT, HOST, () => console.log(`finance MCP on http://${HOST}:${PORT}/mcp`));
