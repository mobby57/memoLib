# MemoLib Terraform — Supervised Infrastructure Automation

Status: **DESIGN / READ-ONLY DISCOVERY**  
Mode: **SUPERVISED**  
Production authority: **HUMAN ONLY**

## Purpose

Introduce Terraform as an infrastructure-as-code capability without changing MemoLib's application deployment, database, network, tenant isolation, or production state until the real target topology has been verified.

This directory is the governance and implementation entry point. It is not evidence that infrastructure has already been provisioned.

## Repository facts observed during initial discovery

The repository README on `main` describes Next.js, Vercel, Neon PostgreSQL, Upstash, and Docker for local development. The Cloud Architect rule also describes a Vercel/Neon-oriented topology. The operator's current target architecture, however, is a locally deployed MemoLib installation with controlled outbound Internet communications through a gateway.

These descriptions are not yet reconciled. **No Terraform provider, resource, backend, state location, cloud account, local host, or network resource is approved by this initial scaffold.**

The initial GitHub code search did not find existing `.tf` files on the default branch. This is a search result, not a complete filesystem proof.

## Non-negotiable safety invariants

1. No production `terraform apply`, `destroy`, import, state migration, or state mutation by an AI agent.
2. No credentials, state files, plans containing secrets, client data, or legal documents in Git.
3. No access to production credentials during READ_ONLY, PROPOSE, or SANDBOX.
4. Every proposed change is bound to repository, branch, base commit, changed-file set, plan artifact digest, and expiry.
5. The plan must be reviewed independently from the agent that authored it.
6. Human approval is explicit, scoped, one-time, and invalidated by any change to the commit, diff, plan, target, or expiry.
7. CI success is evidence of checks only; it is not authorization to deploy.
8. No automatic merge, production deployment, database migration, DNS change, firewall change, or data-plane action.
9. Fail closed on missing evidence, unknown target, policy violation, tool timeout, or drift.
10. MemoLib application data and tenant isolation are outside Terraform's authority unless separately assessed and explicitly approved.

## Operating modes

| Mode | Allowed | Forbidden |
|---|---|---|
| READ_ONLY | Inspect docs, topology declarations, provider versions, state metadata without secrets | Writes, credentials, apply |
| PROPOSE | Generate code and a proposed plan in an isolated branch/workspace | Apply, merge, production access |
| SANDBOX | Run fmt, validate, tests, policy checks and plan against disposable fixtures/non-production targets | Production credentials or real production mutation |
| SUPERVISED_APPLY | Prepare an exact, reviewed execution package and request human authorization | Autonomous approval; production apply by an agent |

For this project, SUPERVISED means **supervised preparation**, not permission for an AI to execute production changes. Any future non-production apply also requires an explicit approval bound to the exact plan.

## Required agent roles

- **Infrastructure Architect:** discovers and documents the actual target topology; cannot write deployment code.
- **Terraform Engineer:** proposes Terraform code in a dedicated branch; cannot approve its own work.
- **Security Reviewer:** checks IAM, network exposure, secret handling, data locality, tenant boundaries, and least privilege.
- **Test & Policy Agent:** runs formatting, validation, static policy checks, and sandbox tests; reports raw outputs.
- **Independent Evidence Auditor:** verifies provenance, hashes, test results, plan identity, approval binding, and expiry; cannot author the proposal.
- **Human Owner:** approves or rejects the exact change package and target.

## Mandatory evidence package

Each proposal must contain:

- Unique proposal ID.
- Repository full name, branch, base commit SHA, and proposed commit SHA.
- Exact changed-file list and SHA-256 digest.
- Terraform version and provider lock-file digest.
- Backend and workspace identity (never credentials).
- Target environment and account/subscription/project identity (redacted identifiers only).
- `fmt`, `validate`, policy and test results with timestamps.
- Plan artifact digest and a redacted human-readable plan summary.
- Security review and explicit risk classification.
- Rollback/recovery procedure and known limitations.
- Independent auditor result.
- Human decision, approver identity, scope, timestamp, expiry, and bound hashes.

Missing or mismatched evidence means **BLOCKED**.

## Initial implementation stages

1. Reconcile the deployed topology with repository documentation.
2. Inventory infrastructure ownership and existing state; do not import or modify state yet.
3. Select only the first low-risk, non-production resource to manage.
4. Define provider/backend/version pinning and secret/state protections.
5. Implement isolated sandbox checks and policy gates.
6. Add approval-bound evidence and independent review.
7. Run a tabletop exercise with stale plan, changed diff, expired approval, wrong target, CI failure, and timeout.
8. Only after successful evidence review, propose a separately scoped non-production apply.

## Exit criteria for the discovery stage

- Actual local/on-premise and gateway topology confirmed by operator and technical evidence.
- Cloud services, if any, identified individually with ownership and data-flow purpose.
- Existing deployment and backup/restore procedures inspected.
- Terraform ownership boundary documented.
- No production credentials or state accessed by agents.
- No infrastructure changes performed.

## Current status

**Branch scaffold created. No Terraform resource code has been added. No plan or apply has been run. No production system has been changed.**
