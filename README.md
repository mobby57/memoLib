# MemoLib

**AI-assisted legal practice management for law firms and legal professionals.**

MemoLib is designed to help a legal team manage the complete lifecycle of a client matter: from first contact and document intake to case follow-up, deadlines, communications, billing and an auditable history.

It is a legal operations platform—not a general-purpose chatbot. AI is an assistance layer inside controlled workflows; lawyers remain responsible for legal decisions and sensitive external actions.

> **Project status:** This README distinguishes the product vision and target architecture from implementation evidence visible in the repository. A feature appearing in source code or a dependency list does not, by itself, prove that it is fully integrated, secure, deployed or production-ready.

---

## 1. Product vision

MemoLib aims to provide one coherent workspace for a law firm to:

- receive and qualify prospective-client requests;
- manage clients, contacts and legal matters;
- collect, classify, process and store case documents;
- centralize email and relevant client communications;
- organize tasks, procedural deadlines and reminders;
- use AI to assist with document analysis, information extraction and drafting;
- identify missing information and suggest next steps for human review;
- provide clients with a controlled portal for permitted exchanges;
- preserve case history, decisions, activity and audit evidence;
- understand usage and allocate costs, including dossier-based billing.

The product is intended to support legal professionals, initially with workflows relevant to French legal practice. Legal packs and jurisdiction-specific rules must remain configurable; the core product should not be hard-coded to a single legal system.

## 2. Main product areas

| Area | Intended capabilities |
| --- | --- |
| Client intake | Request capture, qualification, conflict-check support and onboarding |
| Client and contact management | Client records, contacts, permissions and relationship history |
| Matter management | Dossiers, status, assignment, priorities, events and timelines |
| Document management | Secure upload, validation, classification, extraction, search and export |
| Communications | Email intake, correspondence history, drafts and approved sending |
| Tasks and deadlines | Task assignment, reminders, deadline extraction and lawyer validation |
| AI assistance | Summaries, classification, extraction, missing-information detection and draft generation |
| Client portal | Authenticated, matter-scoped document exchange and communication |
| Reporting and audit | Activity history, operational reporting, traceability and usage |
| Billing | Subscription management and configurable usage-based billing |

The exact scope and readiness of each workflow must be checked against its implementation and tests. This table describes the product scope, not a blanket claim that every capability is production-ready.

## 3. Target architecture

### 3.1 Intended hosted architecture

The current target architecture is based on the following services:

| Layer | Target technology | Purpose |
| --- | --- | --- |
| Web application and API | Next.js, React, TypeScript | User workspace, client-facing surfaces and application APIs |
| Real-time service | Dedicated WebSocket service | Live updates and collaboration |
| Hosting | Railway.app | Application and service hosting; production region and topology must be confirmed |
| Database | PostgreSQL, with Neon as the intended managed database option | Tenant-scoped application data and relational records |
| Payments and usage | Stripe | Subscriptions and metered dossier usage |
| AI inference | Mistral | AI-assisted analysis and document workflows |
| Transactional email | Resend | System notifications and approved transactional messages |
| Cache and ephemeral state | Upstash Redis | Rate limiting, caching and selected real-time/session use cases |
| Observability | Sentry | Error and performance monitoring |

This is the **target**, not a statement that all services are connected and operational in production. Railway configuration, service separation, data location, provider contracts, secrets, backups and recovery procedures require deployment-level verification.

### 3.2 Deployment topology: decision to keep explicit

The repository contains more than one deployment direction, including Railway, Vercel, Render and Docker-related configuration. A separate architecture proposal also describes a local law-firm installation with a controlled outbound gateway and a hosted client portal.

These models have materially different data-flow, availability, support and security implications. The intended production topology must be explicitly approved and documented before deployment automation or customer security claims are based on it.

**Do not interpret the presence of a deployment file, provider SDK or environment variable as proof of a live production deployment.** Vercel configuration may remain in the repository; Vercel is not the target production host described in this README.

## 4. Security, confidentiality and privacy principles

MemoLib is intended for workflows that may involve confidential legal and personal information. Security controls must be implemented, tested and reviewed across the full request and data lifecycle.

- **Tenant isolation:** every tenant-scoped read and write must enforce the authenticated user's firm and matter permissions.
- **Access control:** apply role-based and least-privilege authorization on both UI and server/API boundaries.
- **Confidential documents:** validate file type and size, scan uploads, control access, and protect stored and transmitted content.
- **Encryption:** use TLS in transit and appropriate encryption at rest; document key ownership, rotation, backup and recovery.
- **Client portal isolation:** clients may access only explicitly authorized resources for their own matters. The portal must never expose an internal workspace, another client or another firm.
- **AI data access and egress:** send only the minimum permitted information to an AI provider. Provider, purpose, retention, region and contractual terms must be reviewed.
- **Human approval:** sensitive legal decisions, external communications and consequential actions require an authorized human decision.
- **Auditability:** record relevant access and actions with actor, timestamp, resource and outcome; protect audit records against unauthorized alteration.
- **Resilience:** define backup, restore, retention, incident response and business-continuity procedures.
- **Privacy:** design for GDPR and applicable French data-protection requirements, including data minimization, purpose limitation and data-subject rights.

These are product requirements and engineering principles, not a certification or a claim that every control has already been independently verified. A security or compliance claim must be supported by current evidence.

## 5. AI governance

AI is an assistant to the legal professional. It does not replace the lawyer's judgment or authority.

The required workflow is:

`Input → Analysis → Proposal → Evidence → Human approval → Authorized execution → Audit trail`

AI may assist with:

- extracting facts, dates, entities and document metadata;
- classifying incoming requests and documents;
- summarizing correspondence or case materials;
- identifying potentially missing information;
- suggesting relevant legal sources for professional verification;
- drafting documents or replies for review.

AI must not:

- make a final legal decision on behalf of a lawyer;
- autonomously send sensitive external communications;
- submit or file a legal act without explicit authorization;
- silently alter a validated matter record;
- claim that a legal source, deadline or fact has been verified without evidence.

Every consequential action must be attributable. An agent must not approve, validate or certify its own work. If evidence, authorization or provider status is missing or inconsistent, the workflow must fail closed.

## 6. Commercial model

The intended commercial model combines:

1. **Setup or installation fees** for onboarding, configuration and integrations;
2. **Recurring subscription** for access, maintenance and support;
3. **Usage-based billing** for dossier-related consumption, subject to a clearly defined billable event.

Plans, prices, included quotas, overages and the exact definition of a billable dossier are business decisions and must be documented separately. No price or usage rate is implied by this README.

Billing events must be idempotent, traceable to a tenant and dossier, and reconciled with the payment provider. A dossier must not be billed twice because of retries, duplicate webhooks or repeated processing.

## 7. Technology visible in the repository

The dependency manifest and repository configuration show the following technologies or integrations are present in the codebase:

- Next.js and React with TypeScript;
- Prisma and PostgreSQL-related tooling, including Neon support;
- Clerk-related authentication dependencies;
- Stripe SDK and billing-related dependencies;
- Resend and other email-related packages;
- Upstash Redis and rate-limiting packages;
- Sentry SDKs;
- Socket.IO packages;
- Ollama-related local AI workflows and regex fallback references in project documentation/code.

Presence in the repository is not proof of active production use. The target architecture additionally names Railway, Mistral, Resend, Upstash and Neon; their actual environment configuration, integration coverage and production status must be verified independently.

## 8. Current project status

Use the following status vocabulary in project documentation and release communication:

| Status | Meaning |
| --- | --- |
| **IMPLEMENTED** | Relevant code exists; scope and limitations are identified |
| **CONFIGURED** | Configuration exists for a specific environment |
| **VERIFIED** | A repeatable check or test has produced current evidence |
| **IN PROGRESS** | Work is actively being developed |
| **PLANNED** | Intended, but not yet implemented |
| **NOT VERIFIED** | Evidence is missing, stale or insufficient |

### Repository-level observations

- The repository contains a Next.js application, Prisma tooling, tests and multiple deployment-related configuration files.
- The package manifest includes dependencies for Stripe, Resend, Upstash, Sentry, Socket.IO, Clerk and AI-related integrations.
- A Railway deployment configuration file is present.
- The repository also contains legacy or alternative deployment references, including Vercel.
- The existence of code, scripts, tests or configuration does not establish that a feature works end-to-end or is deployed for real users.

### Not claimed by this README

Unless supported by fresh, reproducible evidence, this README does **not** claim:

- a production deployment or production availability;
- active pilot firms, active lawyers or paying customers;
- a fixed test count, passing build, zero TypeScript errors or a security certification;
- independently verified tenant isolation or complete GDPR compliance;
- a measured AI accuracy rate or a fixed AI cost per dossier;
- that every listed integration is enabled in production.

Release status should be supported by CI results, deployment records, security reviews, operational monitoring and documented acceptance evidence.

## 9. Development

### Prerequisites

- Node.js version compatible with the repository's current toolchain;
- npm;
- PostgreSQL for local database workflows;
- environment credentials only for the integrations being tested.

### Local setup

```bash
git clone https://github.com/mobby57/memoLib.git
cd memoLib
npm install
```powershell
Copy-Item .env.example .env.local
```

On macOS or Linux:

```bash
cp .env.example .env.local
```

Add local development values to `.env.local`; never commit secrets. Then generate the Prisma client and apply the migrations to a **disposable or dedicated local development database**:

```bash
npx prisma generate
npx prisma migrate dev
npm run dev
```

The local application is normally available at `http://localhost:3000`. If the repository's current setup instructions or migration state differ, follow the relevant maintained documentation rather than forcing a database reset.

### Useful checks

The repository defines scripts for these checks:

```bash
npm run type-check
npm run lint
npm test
npm run build
```

Run the checks relevant to the files changed. Record the exact command, environment, result and commit SHA. Do not report a check as passing unless it was run successfully against the proposed commit.

## 10. Engineering and contribution principles

1. Keep changes scoped, reviewable and traceable.
2. Do not include secrets, real client data or confidential matter documents in source control, fixtures, logs or AI prompts.
3. Enforce authorization on the server; hiding a UI control is not access control.
4. Add tests for tenant boundaries, authorization, billing idempotency, document access and sensitive workflows.
5. Treat database migrations and billing changes as high-risk changes requiring explicit review.
6. Keep production credentials and production state outside agent and routine CI access.
7. Require independent review and human approval before sensitive execution or production changes.
8. Document limitations and evidence; never replace a failed check with an unsupported success claim.

## 11. Documentation and project links

- [Documentation index](docs/README.md)
- [Technical documentation directory](docs/)
- [GitHub Actions](https://github.com/mobby57/memoLib/actions)
- [Issues and bug reports](https://github.com/mobby57/memoLib/issues)
- [License](LICENSE)

For architecture, security, deployment and operational decisions, the relevant technical document is the source of truth. Keep this README as the product and project entry point rather than duplicating detailed runbooks here.

---

**MemoLib — legal work, organized; AI assistance, under professional control.**
