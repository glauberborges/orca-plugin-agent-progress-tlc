# billing proofs

**HEAD**: abc1234
**Tree**: dirty - src/a.ts
**Shell**: /bin/sh
**Result**: 2 pass, 2 fail

| Check | Proof | Result |
| --- | --- | --- |
| BILL-01 | `run unit` | pass |
| BILL-02 | `(none)` | **no test names it** - name a test after the requirement |
| Run unit | `npx vitest` | **fail** - exit 1 |
| Build | `npm run build` | pass |
