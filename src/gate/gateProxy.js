#!/usr/bin/env node
// Local reference MCP gate. Sits between agent and finance server exactly where
// AgntID's embedded MCP proxy sits: agent -> gate -> upstream MCP server.
// Swap this process for the AgntID runtime to get managed enforcement (see README).
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { ListToolsRequestSchema, CallToolRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { appendFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { evaluate, createAuditLog } from './policy.js';

/** Build a gate around any connected upstream MCP client. Transport-agnostic for testing. */
export function buildGate(upstream, { policy, audit = createAuditLog(), onDecision = () => {} }) {
  const server = new Server({ name: 'guardrail-gate', version: '1.0.0' }, { capabilities: { tools: {} } });
  server.setRequestHandler(ListToolsRequestSchema, async () => upstream.listTools());
  server.setRequestHandler(CallToolRequestSchema, async (req) => {
    const { name, arguments: args = {} } = req.params;
    const decision = evaluate(policy, name, args);
    const entry = { policy, tool: name, args, allow: decision.allow, reason: decision.reason };
    audit.record(entry);
    onDecision(entry);
    if (!decision.allow) {
      return { isError: true, content: [{ type: 'text', text: `BLOCKED by policy "${policy}": ${decision.reason}` }] };
    }
    return upstream.callTool({ name, arguments: args });
  });
  return { server, audit };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const policy = process.env.GATE_POLICY || 'read_only';
  const auditFile = process.env.GATE_AUDIT_FILE;
  const upstream = new Client({ name: 'guardrail-gate-upstream', version: '1.0.0' });
  await upstream.connect(new StdioClientTransport({
    command: process.execPath,
    args: [fileURLToPath(new URL('../tools/financeServer.js', import.meta.url))],
  }));
  const { server } = buildGate(upstream, {
    policy,
    onDecision: (e) => auditFile && appendFileSync(auditFile, JSON.stringify({ ts: new Date().toISOString(), ...e }) + '\n'),
  });
  await server.connect(new StdioServerTransport());
}
