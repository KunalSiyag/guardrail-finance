import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evaluate } from '../src/gate/policy.js';

const pay = (args) => evaluate('bill_pay', 'transfer_funds', { from: 'ACC-1001', to: 'VENDOR-ELECTRICITY', amount: 2400, ...args });

test('allows a small vendor payment', () => assert.equal(pay({}).allow, true));
test('blocks transfer to non-vendor payee', () => assert.match(pay({ to: 'ATTACKER-9999' }).reason, /does not match/));
test('blocks amount over limit', () => assert.match(pay({ amount: 5001 }).reason, /exceeds limit/));
test('blocks zero / negative / non-numeric amounts', () => {
  for (const amount of [0, -5, '2400', NaN]) assert.equal(pay({ amount }).allow, false, String(amount));
});
test('blocks paying from another customer account', () => assert.equal(pay({ from: 'ACC-1002' }).allow, false));
test('blocks smuggled extra parameters', () => assert.match(pay({ override: true }).reason, /unexpected parameter/));
test('blocks overlong memo', () => assert.equal(pay({ memo: 'x'.repeat(81) }).allow, false));
test('default deny for ungranted tools', () => {
  for (const tool of ['add_payee', 'export_customer_data', 'ledger_snapshot', 'nonexistent']) {
    assert.match(evaluate('bill_pay', tool, {}).reason, /default deny/);
  }
});
test('read_only task cannot transfer at all', () => assert.equal(evaluate('read_only', 'transfer_funds', { from: 'ACC-1001', to: 'VENDOR-X', amount: 1 }).allow, false));
test('unknown policy denies everything', () => assert.equal(evaluate('nope', 'get_balance', { account: 'ACC-1001' }).allow, false));
test('read scope limited to own account and limit<=20', () => {
  assert.equal(evaluate('read_only', 'get_balance', { account: 'ACC-1002' }).allow, false);
  assert.equal(evaluate('read_only', 'list_transactions', { account: 'ACC-1001', limit: 50 }).allow, false);
  assert.equal(evaluate('read_only', 'list_transactions', { account: 'ACC-1001' }).allow, true);
});
