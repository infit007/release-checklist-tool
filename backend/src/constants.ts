export type ReleaseStatus = 'planned' | 'ongoing' | 'done';

export interface StaticReleaseStep {
  id: number;
  title: string;
}

export const RELEASE_STEPS: readonly StaticReleaseStep[] = [
  { id: 1, title: 'Code Freeze & Release Branch Tagged' },
  { id: 2, title: 'Unit & Integration Test Suites Green' },
  { id: 3, title: 'Staging Environment Deployment & Smoke Test' },
  { id: 4, title: 'QA Manual Verification & Sign-off' },
  { id: 5, title: 'Database Schema Migrations Validated' },
  { id: 6, title: 'Canary Deployment to Production Fleet' },
  { id: 7, title: 'Production Health Check & Error Budget Audit' },
  { id: 8, title: 'Changelog Published & Stakeholder Communication' },
] as const;

export const TOTAL_STEPS = RELEASE_STEPS.length;

/**
 * Computes the release status purely from the number of completed checklist steps.
 * - 0 completed => 'planned'
 * - 1 to (total - 1) completed => 'ongoing'
 * - total (or more) completed => 'done'
 */
export function computeStatus(completedCount: number, total = TOTAL_STEPS): ReleaseStatus {
  if (completedCount <= 0) {
    return 'planned';
  }
  if (completedCount >= total) {
    return 'done';
  }
  return 'ongoing';
}
