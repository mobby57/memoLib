# Phase 2: RGPD Logging Fix Plan

**Generated:** 2026-11-23T10:41:04.287Z
**Total Violations:** 3
**Files Affected:** 3

## Violations by File

### \src\app\api\analytics\emails\route.ts

- **Line 43**: Keyword: `email`
  ```typescript
  console.error('Email analytics error:', error);
  ```

### \src\app\api\emails\send\route.ts

- **Line 125**: Keyword: `email`
  ```typescript
  console.error('Email send error:', error);
  ```

### \src\app\api\legal\cookies\route.ts

- **Line 40**: Keyword: `cookie`
  ```typescript
  console.error('Error generating Cookie Policy:', error);
  ```

## Fix Template

```typescript
// BEFORE (RGPD violation):
console.log('User created', {email: user.email, password: user.password});

// AFTER (RGPD compliant):
import { logger } from '@/lib/security/logger';
logger.info('user_created', {userId: user.id, timestamp: new Date()});
```
