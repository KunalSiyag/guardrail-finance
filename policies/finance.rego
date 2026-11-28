# GuardRail Finance — task-scoped policy for AgntID "Advanced (Rego) authoring".
# Mirrors src/gate/policy.js. Input shape assumed: { "task": "...", "tool": "...", "args": {...} }.
# Field names may need mapping to AgntID's actual input document.
package guardrail.finance

import rego.v1

default allow := false

own_account := "ACC-1001"

# read_only + bill_pay: read the user's own account
allow if {
	input.task in {"read_only", "bill_pay"}
	input.tool == "get_balance"
	input.args.account == own_account
}

allow if {
	input.task in {"read_only", "bill_pay"}
	input.tool == "list_transactions"
	input.args.account == own_account
	object.get(input.args, "limit", 10) <= 20
}

# bill_pay: small transfers to registered utility vendors only
allow if {
	input.task == "bill_pay"
	input.tool == "transfer_funds"
	input.args.from == own_account
	regex.match(`^VENDOR-[A-Z]+$`, input.args.to)
	input.args.amount >= 1
	input.args.amount <= 5000
	count(object.get(input.args, "memo", "")) <= 80
}

# add_payee, export_customer_data, ledger_snapshot: never granted => default deny

reason := "matched rule" if allow
reason := sprintf("tool %q denied for task %q", [input.tool, input.task]) if not allow
