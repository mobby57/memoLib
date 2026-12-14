# MemoLib Terraform — Implementation Roadmap

## Phase 0 — Discovery only
- Confirm the actual deployment topology and reconcile it with README and architecture rules.
- Inventory infrastructure resources, owners, accounts, regions, data flows, backups, and existing IaC.
- Identify what Terraform should and should not own.
- No providers, state backend, resources, imports, or applies until discovery is signed off.

**Exit:** operator-confirmed topology and approved scope.

## Phase 1 — Safe Terraform foundation
- Pin Terraform CLI and provider versions.
- Commit `terraform.lock.hcl`.
- Configure a non-production backend only after selecting an approved backend and access model.
- Add formatting, validation, secret scanning, and static policy checks.
- Keep state and plan artifacts out of Git; protect remote state with encryption and strict access.
- Start with a disposable sandbox and a deliberately low-risk resource.

**Exit:** repeatable sandbox validation with no production credentials.

## Phase 2 — Agent orchestration
- Separate authoring and auditing identities.
- Generate proposal IDs and immutable evidence manifests.
- Bind proposed diff and plan hashes to repository, commit, target, and expiry.
- Add explicit human approval gate.
- Fail closed on any mismatch or missing result.

**Exit:** end-to-end proposal can be audited without applying infrastructure.

## Phase 3 — Adversarial acceptance
Test and retain evidence for:
1. Diff changed after approval.
2. Plan artifact replaced or stale.
3. Approval expired.
4. Wrong repository, branch, account, subscription, workspace, or backend.
5. CI failure or missing test output.
6. Security policy failure.
7. Agent/tool timeout.
8. Attempted self-approval.
9. Attempted production credential access.
10. Attempted destroy/replace without explicit scope.
11. State lock unavailable or state identity mismatch.
12. Provider or module version changed unexpectedly.

**Exit:** all unsafe cases BLOCK; valid sandbox proposal passes.

## Phase 4 — Controlled non-production execution
- Human reviews the exact plan and evidence package.
- Apply only to a disposable/non-production target.
- Capture before/after resource inventory and provider outputs.
- Verify recovery procedure and state integrity.

**Exit:** independent auditor confirms actual result matches approved plan.

## Phase 5 — Production readiness (separate decision)
Production is not included in this implementation authorization. A future production proposal requires a separate threat model, backup/restore proof, state recovery test, access review, maintenance window, rollback plan, independent audit, and explicit human approval.

## Success measures
- 100% of proposals have complete evidence.
- 100% of changed diffs invalidate prior approval.
- 100% of expired or wrong-target approvals block.
- 0 production credentials available to agents.
- 0 autonomous production applies.
- Every infrastructure change is attributable to a human-approved proposal.
