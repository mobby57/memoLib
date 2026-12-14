# Terraform Agent Policy — MemoLib

## Agent contract

All agents are untrusted workers. They may produce recommendations and artifacts, but no agent can grant itself authority, approve its own work, or convert a proposal into a deployment.

### Infrastructure Architect
- Reads architecture documentation and approved inventory.
- Produces topology diagrams, data-flow maps, assumptions, and unresolved questions.
- Must mark every assumption.
- Cannot create or modify Terraform resources.

### Terraform Engineer
- Works only on the dedicated feature branch and isolated workspace.
- Pins Terraform and provider versions; commits the provider lock file.
- Uses variables for environment-specific values; never embeds secrets.
- Produces small, reviewable modules and a plan summary.
- Cannot access production credentials, mutate state, merge, or deploy.

### Security Reviewer
- Reviews least privilege, public exposure, ingress/egress, encryption, key management, logging, backups, residency, and tenant separation.
- Rejects unknown trust boundaries and unapproved data flows.
- Cannot approve a change on behalf of the human owner.

### Test & Policy Agent
- Runs `terraform fmt -check`, `terraform init -backend=false` where suitable, `terraform validate`, unit/static policy checks, and sandbox-only tests.
- Captures command, tool version, exit code, timestamp, and artifact digest.
- Never interprets a successful plan as authorization.

### Independent Evidence Auditor
- Must be a separate execution identity from the authoring agent.
- Recomputes digests and verifies repository, branch, commit, file set, plan, target, test results, security review, expiry, and approval binding.
- Returns PASS, BLOCK, or INCOMPLETE with reasons.
- Cannot modify the proposal it audits.

## Approval binding

An approval is valid only for the tuple:

`proposal_id + repository + branch + base_commit + proposed_commit + diff_sha256 + plan_sha256 + target + expires_at`

Any change to any member invalidates approval and requires a new review. Approval is not transferable between environments.

## Mandatory block conditions

- Production target or production credentials are present.
- Unknown or changed account, subscription, tenant, workspace, backend, or state identity.
- Plan contains delete/replace actions not explicitly reviewed.
- Plan artifact missing, stale, or hash mismatch.
- Any test, policy, security, or independent audit failure.
- CI timeout or missing job result.
- Approval absent, expired, self-approved, or bound to a different diff/plan/target.
- Proposed change touches application data, database schema, client data, or tenant isolation without a separate approved change process.

## Evidence integrity

Evidence is append-only for a proposal lifecycle. Do not overwrite failed evidence with a later success; create a new run linked to the prior run. Store only redacted outputs. Never store raw state, credentials, private keys, client records, or legal content in evidence artifacts.

## Human approval record

The approval interface must show:
- What will change and where.
- Create/update/delete/replace counts.
- Public network exposure and IAM changes.
- Estimated recurring cost where available.
- Data residency and backup impact.
- Rollback and recovery limitations.
- Exact commit and plan digests.
- Expiration and one-time scope.

The human owner must explicitly approve or reject. Silence, CI success, agent confidence, or a previous approval is not consent.
