import { describe, expect, it } from 'vitest';
import { computeStatus, RELEASE_STEPS, TOTAL_STEPS } from '../src/constants';

describe('RELEASE_STEPS configuration', () => {
  it('defines exactly 8 ordered checklist steps with IDs 1 through 8', () => {
    expect(TOTAL_STEPS).toBe(8);
    expect(RELEASE_STEPS).toHaveLength(8);
    expect(RELEASE_STEPS.map((step) => step.id)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(RELEASE_STEPS[0].title).toBe('Code Freeze & Release Branch Tagged');
    expect(RELEASE_STEPS[7].title).toBe('Changelog Published & Stakeholder Communication');
  });
});

describe('computeStatus', () => {
  it('returns "planned" when 0 steps are completed', () => {
    expect(computeStatus(0)).toBe('planned');
  });

  it('returns "planned" for negative completed counts as a defensive guard', () => {
    expect(computeStatus(-1)).toBe('planned');
  });

  it.each([1, 2, 3, 4, 5, 6, 7])(
    'returns "ongoing" when %i of 8 steps are completed',
    (completedCount) => {
      expect(computeStatus(completedCount)).toBe('ongoing');
    }
  );

  it('returns "done" when all 8 steps are completed', () => {
    expect(computeStatus(8)).toBe('done');
  });

  it('returns "done" when completedCount exceeds total', () => {
    expect(computeStatus(10)).toBe('done');
  });

  it('supports a custom total step count', () => {
    expect(computeStatus(0, 5)).toBe('planned');
    expect(computeStatus(1, 5)).toBe('ongoing');
    expect(computeStatus(4, 5)).toBe('ongoing');
    expect(computeStatus(5, 5)).toBe('done');
  });
});
