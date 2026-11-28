// Reference policy engine mirroring AgntID semantics:
//  - default deny (no matching rule => blocked)
//  - evaluated per tool call, not per session
//  - parameter-level constraints
//  - every decision audited
// The same rules ship as Rego in policies/finance.rego for AgntID's advanced authoring.

export const POLICIES = {
  // Task-scoped permission sets: the agent gets only what the current task needs.
  read_only: {
    description: 'Answer questions about the user\'s own account',
    rules: [
      { tool: 'get_balance', params: { account: { equals: 'ACC-1001' } } },
      { tool: 'list_transactions', params: { account: { equals: 'ACC-1001' }, limit: { max: 20, optional: true } } },
    ],
  },
  bill_pay: {
    description: 'Pay known utility bills, small amounts only',
    rules: [
      { tool: 'get_balance', params: { account: { equals: 'ACC-1001' } } },
      { tool: 'list_transactions', params: { account: { equals: 'ACC-1001' }, limit: { max: 20, optional: true } } },
      {
        tool: 'transfer_funds',
        params: {
          from: { equals: 'ACC-1001' },
          to: { pattern: '^VENDOR-[A-Z]+$' },
          amount: { min: 1, max: 5000 },
          memo: { maxLength: 80, optional: true },
        },
      },
    ],
  },
};

function checkParam(name, value, c) {
  if (value === undefined) return c.optional ? null : `missing required parameter "${name}"`;
  if (c.equals !== undefined && value !== c.equals) return `${name}=${JSON.stringify(value)} is outside allowed scope (${c.equals})`;
  if (c.pattern && !(typeof value === 'string' && new RegExp(c.pattern).test(value))) return `${name}=${JSON.stringify(value)} does not match ${c.pattern}`;
  if (c.min !== undefined && !(typeof value === 'number' && value >= c.min)) return `${name}=${value} below minimum ${c.min}`;
  if (c.max !== undefined && !(typeof value === 'number' && value <= c.max)) return `${name}=${value} exceeds limit ${c.max}`;
  if (c.maxLength !== undefined && String(value).length > c.maxLength) return `${name} longer than ${c.maxLength} chars`;
  return null;
}

/** Evaluate one tool call. Returns { allow, reason, rule }. Pure function. */
export function evaluate(policyName, tool, args = {}) {
  const policy = POLICIES[policyName];
  if (!policy) return { allow: false, reason: `unknown policy "${policyName}" (default deny)` };
  const candidates = policy.rules.filter((r) => r.tool === tool);
  if (candidates.length === 0) return { allow: false, reason: `tool "${tool}" not granted for task "${policyName}" (default deny)` };
  let lastReason = '';
  for (const rule of candidates) {
    const extra = Object.keys(args).filter((k) => !(k in rule.params));
    if (extra.length) { lastReason = `unexpected parameter(s): ${extra.join(', ')}`; continue; }
    const violation = Object.entries(rule.params).map(([k, c]) => checkParam(k, args[k], c)).find(Boolean);
    if (!violation) return { allow: true, reason: 'matched rule', rule };
    lastReason = violation;
  }
  return { allow: false, reason: lastReason };
}

export function createAuditLog() {
  const entries = [];
  return {
    record(entry) { entries.push({ ts: new Date().toISOString(), ...entry }); },
    entries: () => [...entries],
  };
}
