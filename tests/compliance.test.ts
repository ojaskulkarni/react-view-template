// Compliance Report tests (Dec 22, 2026): the report is a pure
// derivation over the existing workflow steps — counts and
// percent from statuses, current-step selection (the first step
// not complete = where work resumes), last activity from the
// workflow history, and the cross-business summary.

import { describe, expect, test } from "bun:test";
import {
  businessCompliance,
  complianceSummary,
  seedData,
  type AppData,
} from "../src/data/app-data";
import type { Business, WorkflowStep } from "../src/domain/types";

describe("per-business derivation (seed data)", () => {
  test("Sunny Day Cafe: 1 complete, 2 reviewed, 4 draft — 14%, resumes at step 1", () => {
    const cafe = seedData.businesses[0]!;
    const row = businessCompliance(seedData, cafe);
    expect(row.complete).toBe(1);
    expect(row.reviewed).toBe(2);
    expect(row.draft).toBe(4);
    expect(row.total).toBe(7);
    expect(row.percentComplete).toBe(14);
    // Step 1 is reviewed, not complete — work resumes there.
    expect(row.currentStep?.stepNumber).toBe(1);
    expect(row.lastActivityAt).toBe("2026-12-19T14:00:00.000Z");
  });

  test("Riverside Dental Studio: all draft — 0%, not started, resumes at step 1", () => {
    const dental = seedData.businesses[1]!;
    const row = businessCompliance(seedData, dental);
    expect(row.complete).toBe(0);
    expect(row.reviewed).toBe(0);
    expect(row.draft).toBe(7);
    expect(row.percentComplete).toBe(0);
    expect(row.currentStep?.stepNumber).toBe(1);
  });
});

describe("summary across businesses", () => {
  test("seed: none fully complete, one in progress, one not started, 7% overall", () => {
    const rows = seedData.businesses.map((b) => businessCompliance(seedData, b));
    const summary = complianceSummary(rows);
    expect(summary.fullyComplete).toBe(0);
    expect(summary.inProgress).toBe(1);
    expect(summary.notStarted).toBe(1);
    expect(summary.overallPercent).toBe(7); // 1 of 14 steps complete
  });

  test("a fully complete business: 100%, no current step, counted fully complete", () => {
    const business: Business = { id: 9, name: "Done LLC" };
    const steps: WorkflowStep[] = Array.from({ length: 7 }, (_, i) => ({
      id: 100 + i,
      businessId: 9,
      stepNumber: i + 1,
      name: `Step ${i + 1}`,
      status: "complete",
      scheduledAt: null,
      needsScheduling: i === 0,
    }));
    const data: AppData = {
      businesses: [business],
      contacts: [],
      users: [],
      businessContacts: [],
      workflowSteps: steps,
      workflowHistory: [],
      periods: [],
      attachments: [],
      messages: [],
    };
    const row = businessCompliance(data, business);
    expect(row.percentComplete).toBe(100);
    expect(row.currentStep).toBeNull();
    expect(row.lastActivityAt).toBeNull(); // no history — the data carries none
    const summary = complianceSummary([row]);
    expect(summary.fullyComplete).toBe(1);
    expect(summary.inProgress).toBe(0);
    expect(summary.notStarted).toBe(0);
    expect(summary.overallPercent).toBe(100);
  });

  test("current step skips completed steps — work resumes at the first gap", () => {
    const business: Business = { id: 9, name: "Partial LLC" };
    const statuses: WorkflowStep["status"][] = [
      "complete",
      "complete",
      "reviewed",
      "draft",
      "draft",
      "draft",
      "draft",
    ];
    const steps: WorkflowStep[] = statuses.map((status, i) => ({
      id: 100 + i,
      businessId: 9,
      stepNumber: i + 1,
      name: `Step ${i + 1}`,
      status,
      scheduledAt: null,
      needsScheduling: i === 0,
    }));
    const data: AppData = {
      businesses: [business],
      contacts: [],
      users: [],
      businessContacts: [],
      workflowSteps: steps,
      workflowHistory: [],
      periods: [],
      attachments: [],
      messages: [],
    };
    const row = businessCompliance(data, business);
    expect(row.currentStep?.stepNumber).toBe(3);
    expect(row.percentComplete).toBe(29); // 2 of 7
  });
});
