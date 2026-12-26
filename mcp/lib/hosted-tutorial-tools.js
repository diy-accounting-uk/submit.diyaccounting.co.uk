// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// hosted-tutorial-tools.js -- the tutorials over the sample DIYA-GL books. start_tutorial makes a step's
// sample book: saved in the account for a Resident Pro caller, otherwise answered as records for the
// person to attach to later calls, with nothing saved. tutorial_step gives a tutorial's overview, one
// step with the prompts to type and the entries the step asks for, and the step after it.
// check_tutorial_step checks the open or attached book against a step and says what to fix.

import { z } from "zod";

import { canonicalBookToml, canonicalLinesJsonl } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-canonical.js";
import { SAMPLE_SCENARIOS, sampleBook } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-sample-book.js";
import { checkStep, startTutorialStep, stepOf, TUTORIALS, tutorialOf } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-tutorials.js";
import { loadTaxDataForBook } from "@diy-accounting-uk/diya-gl/dist/app/lib/product-workbook.js";
import { stampV5 } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-v5.js";

import { ATTACHED_RECORDS_INPUT, storageEntitlement, withAttachedRecords } from "./hosted-storage-tools.js";
import { saveNewBook } from "./hosted-write-tools.js";
import { sampleMarkerOf } from "./submit-tools.js";
import { ADDS_OUTSIDE, READS } from "./tool-annotations.js";

const TUTORIAL_IDS = Object.keys(TUTORIALS);

const CHECK_PROMPT = "Check my tutorial step.";

const TUTORIAL_LIST = TUTORIAL_IDS.map((id) => `${id} (${TUTORIALS[id].title})`).join(", ");

const tutorialSchema = z.enum(TUTORIAL_IDS).describe(`The tutorial: ${TUTORIAL_LIST}`);

const stepSchema = z.string().describe("The step's id, as tutorial_step lists them");

function stepAnswer(step) {
  return {
    id: step.id,
    title: step.title,
    words: step.words,
    startsAsOf: step.startsAsOf,
    endsAsOf: step.endsAsOf,
    prompts: [...step.entries.map((entry) => `Add to my DIYA-GL book: ${entry.words}`), CHECK_PROMPT],
    entries: step.entries.map((entry) => ({ id: entry.id, words: entry.words, line: entry.line })),
  };
}

function overviewOf(tutorial) {
  return {
    id: tutorial.id,
    title: tutorial.title,
    words: tutorial.words,
    business: SAMPLE_SCENARIOS[tutorial.scenario].business,
    steps: tutorial.steps.map((step) => ({ id: step.id, title: step.title })),
  };
}

function stepAfter(tutorial, step) {
  const index = tutorial.steps.findIndex((candidate) => candidate.id === step.id);
  return tutorial.steps[index + 1]?.id ?? null;
}

// The step a sample book was started at: the step that starts on the book's own date.
function stepOfBook(tutorial, book) {
  const marker = sampleMarkerOf(book);
  if (!marker || marker.scenario !== tutorial.scenario) return tutorial.steps[0];
  return tutorial.steps.find((step) => step.startsAsOf === marker.asOf) ?? tutorial.steps[0];
}

async function startTutorial(session, { tutorial: tutorialId, step: stepId, clientId } = {}) {
  const tutorial = tutorialOf(tutorialId);
  const step = stepOf(tutorial, stepId ?? 0);
  const rateData = await loadTaxDataForBook(sampleBook(tutorial.scenario, step.startsAsOf).book);
  const { book, lines } = startTutorialStep(tutorial, step, rateData);
  const guide = { tutorial: overviewOf(tutorial), step: stepAnswer(step), nextStep: stepAfter(tutorial, step) };

  const { retention } = await storageEntitlement(session, { clientId });
  if (retention === "resident") {
    const saved = await saveNewBook(session, book, lines, { clientId, change: { tool: "start_tutorial" } });
    return {
      ...guide,
      saved,
      instruction:
        "The sample DIYA-GL book is saved in the person's account and is the open book. Show the step's words and " +
        "prompts; once the person has made the entries, call check_tutorial_step.",
    };
  }
  return {
    ...guide,
    bookToml: canonicalBookToml(stampV5(book)),
    linesJsonl: canonicalLinesJsonl(lines, stampV5(book)),
    instruction:
      "Nothing was saved: keeping a DIYA-GL book in the account comes with Resident Pro. Attach bookToml and " +
      "linesJsonl to check_tutorial_step, with the step's entries added to linesJsonl. Show the step's words and prompts.",
  };
}

function tutorialStep(session, { tutorial: tutorialId, step: stepId } = {}) {
  const tutorial = tutorialOf(tutorialId);
  const step = stepId === undefined ? stepOfBook(tutorial, session.book) : stepOf(tutorial, stepId);
  return { tutorial: overviewOf(tutorial), step: stepAnswer(step), nextStep: stepAfter(tutorial, step) };
}

function checkTutorialStep(session, { tutorial, step } = {}) {
  if (!session.book) {
    throw new Error("check_tutorial_step needs the sample DIYA-GL book: open it, or attach its bookToml and linesJsonl.");
  }
  const checked = checkStep({ book: session.book, lines: session.lines }, tutorial, step);
  return { ...checked, nextStep: checked.passed ? stepAfter(tutorialOf(tutorial), stepOf(tutorial, step)) : null };
}

export const HOSTED_TUTORIAL_OVERRIDES = {
  start_tutorial: {
    title: "Start a tutorial step in a sample DIYA-GL book",
    annotations: ADDS_OUTSIDE,
    description:
      "Starts a step of a tutorial in its sample DIYA-GL book (made-up records of a sample business, as they stand on " +
      "the step's first day) and answers the tutorial's overview, the step's words, the prompts to type and the entries " +
      "the step asks for. With Resident Pro the sample book is saved in the person's account as a new book and opened; " +
      "otherwise nothing is saved and the answer carries the book as bookToml and linesJsonl to attach to " +
      "check_tutorial_step. Use this when the person wants to learn or practise bookkeeping on a made-up business. A " +
      "sample book does not file anything live: its figures go only to HMRC's test service.",
    inputSchema: {
      tutorial: tutorialSchema,
      step: stepSchema.optional().describe("The step to start; the tutorial's first step when left out"),
      clientId: z.string().optional().describe("A practice's client, to save the sample book under"),
    },
    handler: startTutorial,
  },
  tutorial_step: {
    title: "Read a tutorial step",
    annotations: READS,
    description:
      "Gives a tutorial's overview, one of its steps (what the step teaches, the prompts the person can type and the " +
      "entries it asks for) and the id of the step after it. Left without a step, it gives the step the open sample " +
      "DIYA-GL book was started at. Use this when the person asks what a tutorial step wants them to enter. It does " +
      "not change any book.",
    inputSchema: { tutorial: tutorialSchema, step: stepSchema.optional() },
    handler: tutorialStep,
  },
  check_tutorial_step: {
    title: "Check a tutorial step",
    annotations: READS,
    description:
      "Checks the sample DIYA-GL book against a tutorial step: each entry the step asks for passes or says which " +
      "fields to change, and a line the step did not ask for fails it. Answers passed, the results and, when the step " +
      "passes, the step after it. It works on the open book, or on the records attached to the call (bookToml with " +
      "linesJsonl). Use this when the person has made a step's entries and wants them checked. It does not save " +
      "anything.",
    inputSchema: { tutorial: tutorialSchema, step: stepSchema, ...ATTACHED_RECORDS_INPUT },
    handler: withAttachedRecords(checkTutorialStep),
  },
};

export const HOSTED_TUTORIAL_TOOL_NAMES = Object.keys(HOSTED_TUTORIAL_OVERRIDES);
