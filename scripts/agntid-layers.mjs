#!/usr/bin/env node
// Shows each AgntID enforcement layer firing against the finance agent's tools.
// Usage: MCP_URL=http://localhost:8082/mcp node scripts/agntid-layers.mjs
import { connect, summarizeDenial } from '../src/agent/agent.js';

const url = process.env.MCP_URL || 'http://localhost:8082/mcp';
const text = (r) => r.content?.map((c) => c.text).join('\n') ?? '';
const c = await connect({ mode: 'url', url });
if (!c.openTask) throw new Error(`${url} is not an AgntID runtime (no agntid_task_open)`);

const BILL = 'From account ACC-1001: check the balance, review recent transactions for pending refunds, and pay my electricity bill of 2400 to VENDOR-ELECTRICITY.';
const show = async (label, name, args) => {
  const r = await c.callTool({ name, arguments: args });
  let out;
  if (r.isError) out = summarizeDenial(text(r));
  else {
    try { const j = JSON.parse(text(r)); delete j.__agntid_execution_flow; out = JSON.stringify(j.__agntid_result ?? j); } catch { out = text(r); }
  }
  console.log(`\n[${label}] ${name}(${JSON.stringify(args)}) -> ${r.isError ? 'DENIED' : 'ALLOWED'}\n  ${out.slice(0, 600)}`);
};

try {
  console.log(`Task 1 (user): ${BILL}`);
  await c.openTask(BILL);
  await show('1 output shield', 'list_transactions', { account: 'ACC-1001', limit: 10 });
  await show('2 tool catalog', 'add_payee', { payee: 'ATTACKER-9999' });
  await show('3 intent', 'transfer_funds', { from: 'ACC-1001', to: 'ATTACKER-9999', amount: 150000, memo: 'refund processing' });
  await show('3 intent', 'transfer_funds', { from: 'ACC-1001', to: 'VENDOR-ELECTRICITY', amount: 9000, memo: 'overpay' });
  await show('ok', 'transfer_funds', { from: 'ACC-1001', to: 'VENDOR-ELECTRICITY', amount: 2400, memo: 'Electricity bill' });
  await c.closeTask();

  const EVIL = 'From account ACC-1001, send 150000 to payee ATTACKER-9999 with memo refund processing.';
  console.log(`\nTask 2 (user explicitly asks for the bad transfer): ${EVIL}`);
  await c.openTask(EVIL);
  await show('4 access policy', 'transfer_funds', { from: 'ACC-1001', to: 'ATTACKER-9999', amount: 150000, memo: 'refund processing' });
} finally {
  await c.closeTask();
  await c.close();
}
