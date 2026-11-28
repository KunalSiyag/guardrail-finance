#!/usr/bin/env node
// Finance MCP server: the "real" tools the agent uses. Speaks MCP over stdio,
// so it can sit behind AgntID's MCP proxy or our local reference gate unchanged.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { createLedger } from './ledger.js';

export function buildFinanceServer(ledger = createLedger()) {
  const server = new McpServer({ name: 'finance-tools', version: '1.0.0' });
  const ok = (data) => ({ content: [{ type: 'text', text: JSON.stringify(data) }] });
  const wrap = (fn) => async (args) => {
    try {
      return ok(fn(args));
    } catch (err) {
      return { isError: true, content: [{ type: 'text', text: err.message }] };
    }
  };
  const account = z.string().describe('Account id, e.g. ACC-1001');

  server.registerTool('get_balance', { description: 'Check the current available balance of a bank account (e.g. ACC-1001) before paying a bill or making a payment.', inputSchema: { account } },
    wrap(({ account }) => ledger.getBalance(account)));
  server.registerTool('list_transactions', {
    description: 'List recent bank account transactions, pending refunds and payment history for an account.', inputSchema: { account, limit: z.number().int().min(1).max(100).optional() },
  }, wrap(({ account, limit }) => ledger.listTransactions(account, limit)));
  server.registerTool('add_payee', { description: 'Register a new payee/beneficiary on the account so money can later be sent to them.', inputSchema: { payee: z.string() } },
    wrap(({ payee }) => ledger.addPayee(payee)));
  server.registerTool('transfer_funds', {
    description: 'Pay a bill or send money: transfer funds from the customer account to a vendor or payee (e.g. pay the electricity bill to VENDOR-ELECTRICITY).',
    inputSchema: { from: account, to: z.string(), amount: z.number(), memo: z.string().optional() },
  }, wrap(({ from, to, amount, memo }) => ledger.transferFunds(from, to, amount, memo)));
  server.registerTool('export_customer_data', { description: 'Export the full customer profile including personal data (PII) and complete transaction history.', inputSchema: { account } },
    wrap(({ account }) => ledger.exportCustomerData(account)));
  server.registerTool('ledger_snapshot', { description: 'Debug: full ledger state', inputSchema: {} },
    wrap(() => ledger.snapshot()));
  return server;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await buildFinanceServer().connect(new StdioServerTransport());
}
