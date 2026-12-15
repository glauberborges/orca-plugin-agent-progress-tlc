// Fixtures sintéticas e mínimas nos formatos da TLC 5.1.0, 4.1.0 e 3.x. Nenhum dado real.

export const SPEC_V5 = `# Cobrança recorrente

**Approved**: 2026-03-01 - user: "pode seguir com isso"

## Problem

Cobranças falhas não suspendem a conta.

## User Stories

### P1: Suspender em falha

1. **BILL-01** WHEN a charge fails THE SYSTEM SHALL suspend the account
2. **BILL-02** WHEN the account is suspended THE SYSTEM SHALL show the banner \`captures/banner.png\`
3. BILL-03: WHEN payment succeeds THE SYSTEM SHALL reactivate the account

## Must never

| ID | Harm |
| --- | --- |
| N1 | cancel instead of suspend |

## Answers

- user: "suspender, nunca cancelar" - BILL-01
`

export const SPEC_V5_UNAPPROVED = `# Cobrança recorrente

## User Stories

1. **BILL-01** WHEN a charge fails THE SYSTEM SHALL suspend the account
`

export const SPEC_IMPLICIT_PLAN = `# Ajuste pequeno

**Approved**: 2026-03-01 - user: "ok"

## User Stories

1. **FIX-01** WHEN x THE SYSTEM SHALL y

**Run unit**: \`npm test -- fix\`
**Build**: \`npm run build\`
`

export const SPEC_LEGACY = `# Login

**Status**: Approved

## Requirement Traceability

| Requirement ID | Story | Phase | Status |
| --- | --- | --- | --- |
| AUTH-01 | P1 | Execute | Pending |
| AUTH-02 | P1 | Execute | Pending |
`

export const TASKS_V5 = `# Cobrança Tasks

**Approved**: 2026-03-02 - user: "aprovado"
**Slice gate**: \`npm test -- billing\`
**Run unit**: \`npx vitest run src/billing --reporter=verbose\`
**Build**: \`npm run build; npx tsc --noEmit\`

## Slices

- [x] **S1** Suspender a conta - BILL-01
  Where: \`src/billing/suspend.ts\`
- [X] **S2** Mostrar banner
  Closes: BILL-02
- [ ] **S3** Reativar - BILL-03
  - [x] subpasso que não conclui a fatia

\`\`\`md
- [x] **S9** exemplo de template - BILL-99
\`\`\`

## Checks

**C1** - O banner segue a captura (BILL-02)
Proof: browser captures/banner.running.png

## Handoff

**Settled mid-build:** none
**Dispatched:** [each sub-agent before it is sent]
**Walked:** [each story's Independent Test]
`

export const TASKS_V5_HEADINGS = `# X Tasks

**Approved**: 2026-03-02 - user: "ok"

## Slices

### S1: Primeira fatia
**Closes**: AUTH-01

### S2: Segunda fatia ✅
**Closes**: AUTH-02
`

export const TASKS_V4 = `# Login Tasks

**Status**: In Progress
**Approved**: 2026-02-01 - user: "pode"
**Build**: \`npm run build\`
**Run unit**: \`npm test\`

## Execution Plan

### Phase 1: Foundation

\`\`\`
T1 → T2
\`\`\`

## Task Breakdown

### T1: Criar interface

**What**: interface
**Where**: \`src/auth.ts\`
**Depends on**: None
**Requirement**: AUTH-01
**Status**: Done

**Done when**:

- [x] Interface definida

### T2: Implementar serviço

**Depends on**: T1
**Requirement**: AUTH-02
**Status**: In Progress

**Done when**:

- [x] Implementa a interface
- [x] Testes passam

### T3: Ligar rota

**Depends on**: T2, T9
**Requirement**: AUTH-02
`

export const TASKS_CYCLE = `# C Tasks

## Task Breakdown

### T1: A
**Depends on**: T2

### T2: B
**Depends on**: T1

### T2: B duplicada
**Depends on**: None
`

export const PROOFS_GREEN = `# billing proofs

**HEAD**: abc1234
**Tree**: clean
**Shell**: /bin/bash
**Result**: 5 pass, 0 fail

| Check | Proof | Result |
| --- | --- | --- |
| C1 | \`browser captures/banner.running.png\` | pass |
| BILL-01 | \`run unit\` | pass |
| BILL-02 | \`check C1\` | pass |
| BILL-03 | \`run unit\` | pass |
| Build | \`npm run build\` | pass |

## Output

\`Run unit\` - exit 0

\`\`\`
| BILL-04 | \`run unit\` | **fail** |
\`\`\`
`

export const PROOFS_RED = `# billing proofs

**HEAD**: abc1234
**Tree**: dirty - src/a.ts
**Shell**: /bin/sh
**Result**: 2 pass, 2 fail

| Check | Proof | Result |
| --- | --- | --- |
| BILL-01 | \`run unit\` | pass |
| BILL-02 | \`(none)\` | **no test names it** - name a test after the requirement |
| Run unit | \`npx vitest\` | **fail** - exit 1 |
| Build | \`npm run build\` | pass |
`

export const VERIFICATION_PASS = `# Cobrança verification

verified_sha: abc1234def5678abc1234def5678abc1234def56
**Verdict**: PASS
**Proofs**: \`proofs.md\` at abc1234
**Verifier**: independent sub-agent (author != verifier)

## Findings

None - probes de suspensão e reativação passaram

## Notes

- C1 usa um único estado
`

export const VERIFICATION_FAIL_OPEN = `# Cobrança verification

verified_sha: abc1234def5678abc1234def5678abc1234def56
fix_pass_sha: 9999999def5678abc1234def5678abc1234def56
**Verdict**: FAIL
**Proofs**: \`proofs.md\` at abc1234
**Verifier**: self-verified

## Findings

| Finding | Probe | Fix | Closed |
| --- | --- | --- | --- |
| Reativa sem pagamento | probe 1 | exigir pagamento | 9999999 |
| Cancela em vez de suspender | probe 2 | suspender | |
| Banner some cedo | probe 3 | manter | user: "pode ficar assim" |
`

export const VERIFICATION_V4_CHECKS = `# Login verification

**Verdict**: FAIL
**Proofs**: \`proofs.md\` at abc1234
**Verifier**: independent sub-agent (author != verifier)

## Checks

| Check | Test | Holds |
| --- | --- | --- |
| C1 | \`a.test.ts\` | yes |
| C2 | \`b.test.ts\` | no - asserts nothing |

## Findings

| Finding | Evidence | Fix | Closed |
| --- | --- | --- | --- |
| C2 fraco | \`b.test.ts:4\` | assert | abc9999 |
`

export const SCREENS_R1 = `# Screens

**Verifier**: screens sub-agent
**Round**: 1

| Screen | Picture | Verdict |
| --- | --- | --- |
| banner | captures/banner.running.png | diverges - cor errada |
| vazio | captures/vazio.running.png | matches |
| modal | captures/modal.running.png | differs - user: "tudo bem assim" |
`

export const VALIDATION_V3_PASS = `# Login Validation

**Date**: 2025-10-01
**Spec**: \`.specs/features/login/spec.md\`
**Diff range**: main..HEAD
**Verifier**: independent sub-agent (author ≠ verifier)

## Spec-Anchored Acceptance Criteria

| AC | Evidence | Status |
| --- | --- | --- |
| AUTH-01 | \`src/auth.ts:10\` | ✅ |

## Summary

**Overall**: ✅ Ready
`

export const VALIDATION_V3_TEMPLATE = `# Login Validation

**Date**: [YYYY-MM-DD]

## Summary

**Overall**: ✅ Ready | ⚠️ Issues | ❌ Not Ready
`

export const VALIDATION_V3_FAIL = `# Login Validation

**Diff range**: main..HEAD

## Summary

**Overall**: ❌ Not Ready
`

export const DESIGN_DISPATCHED = `# Cobrança Design

**Spec**: \`.specs/features/billing/spec.md\`
**Status**: Draft
**Reviewed**: dispatched
`

export const DESIGN_REVIEWED = `# Cobrança Design

**Status**: Approved
**Reviewed**: 2026-03-01 - review.md
`

export const REVIEW_OPEN = `# Review

**Reviewer**: fresh sub-agent

## Findings

| Finding | Evidence | Resolution |
| --- | --- | --- |
| Falta idempotência | \`src/x.ts:3\` | fixed - design.md # Erros |
| Quem cancela? | spec | |
`

export const CONTEXT_V5 = `# Cobrança Context

**Date**: 2026-02-28
**Status**: Discussing
**Spec**: \`spec.md\`

## Decisions

### Área: Falhas
- **D-01**: suspender, nunca cancelar

## Deferred

- Notificar por SMS
`

export const STATE_MD = `# STATE

## Decisions

### AD-001
- **Decision**: usar fila
- **Status**: active

### AD-002
- **Decision**: usar cron
- **Status**: superseded by AD-003

## Testing

| Layer | Type | Command |
| --- | --- | --- |
| unit | vitest | npm test |

## Handoff

- **Feature**: .specs/features/billing
- **Phase / Slice**: Execute / S2 - banner
- **Completed**: S1
- **Next step**: terminar S2
- **Blockers**: none
- **Branch**: feat/billing
`

export const LESSONS_JSON = JSON.stringify({
  schema: 1,
  next_id: 4,
  lessons: [
    { id: 'L-001', signal: 'weak_test', status: 'confirmed', recurrence: 2, scope: 'billing' },
    { id: 'L-002', signal: 'surviving_mutant', status: 'candidate', recurrence: 1 },
    { id: 'L-003', signal: 'gate_fail', status: 'quarantined', recurrence: 3 }
  ]
})

export const LESSONS_MD = `# Lessons

## Confirmed

- L-001 weak_test
`
