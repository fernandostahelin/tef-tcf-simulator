import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  estimateNclcFromRawScore,
  getApprovedMcqQuestionsForTask,
  getExamDefinition,
  getExamSection,
  getMcqQuestion,
  getNextSection,
  getSectionsForExam,
  getTaskTemplatesForSection,
  pickMcqQuestionForTask,
} from "./content";
import { isMcqSectionType, isMcqTaskType } from "./content-types";
import { toPublicMcqQuestion } from "./listening-public";

describe("reading content loading", () => {
  it("loads TCF and TEF reading sections with six reading_mcq tasks", () => {
    for (const examId of ["tcf-canada", "tef-canada"] as const) {
      const exam = getExamDefinition(examId);
      assert.ok(exam);
      const readingSectionId = examId === "tcf-canada" ? "tcf-comprehension-ecrite" : "tef-comprehension-ecrite";
      assert.ok(exam.sections.includes(readingSectionId));

      const section = getExamSection(readingSectionId);
      assert.equal(section?.type, "comprehension_ecrite");
      assert.equal(section?.allowBacktrack, false);
      assert.equal(section?.durationMin, 18);

      const tasks = getTaskTemplatesForSection(readingSectionId);
      assert.equal(tasks.length, 6);
      assert.ok(tasks.every((task) => task.type === "reading_mcq"));
      assert.deepEqual(
        tasks.map((task) => task.order),
        [1, 2, 3, 4, 5, 6],
      );
    }
  });

  it("loads original approved reading questions with text stimuli and a valid answer key", () => {
    const question = getMcqQuestion("tcf-ce-q1a");
    assert.ok(question);
    assert.equal(question.stimulusType, "text");
    assert.equal(question.reviewStatus, "approved");
    assert.ok(question.stimulusContent.includes("BIBLIOTHÈQUE"));
    assert.ok(question.choices.some((choice) => choice.id === question.correctChoiceId));

    for (const taskId of ["tcf-ce-task-1", "tef-ce-task-6"]) {
      const pool = getApprovedMcqQuestionsForTask(taskId);
      assert.ok(pool.length >= 2);
      assert.ok(pool.every((item) => item.stimulusType === "text"));
    }
  });

  it("picks a reading question matching the target CECR level when possible", () => {
    const picked = pickMcqQuestionForTask("tcf-ce-task-1", "A1");
    assert.ok(picked);
    assert.equal(picked.taskTemplateId, "tcf-ce-task-1");
    assert.equal(picked.cecrLevel, "A1");
  });
});

describe("attempt flow progression", () => {
  it("runs listening, then reading, then writing for both exams", () => {
    for (const examId of ["tcf-canada", "tef-canada"] as const) {
      const sections = getSectionsForExam(examId);
      assert.deepEqual(
        sections.map((section) => section.type),
        ["comprehension_orale", "comprehension_ecrite", "expression_ecrite"],
      );

      const [listening, reading, writing] = sections;
      assert.equal(getNextSection(examId, listening.id)?.id, reading.id);
      assert.equal(getNextSection(examId, reading.id)?.id, writing.id);
      assert.equal(getNextSection(examId, writing.id), undefined);
    }
  });
});

describe("MCQ and CLB scoring", () => {
  it("treats listening and reading as auto-scored MCQ sections", () => {
    assert.equal(isMcqSectionType("comprehension_orale"), true);
    assert.equal(isMcqSectionType("comprehension_ecrite"), true);
    assert.equal(isMcqSectionType("expression_ecrite"), false);
    assert.equal(isMcqTaskType("reading_mcq"), true);
    assert.equal(isMcqTaskType("listening_mcq"), true);
    assert.equal(isMcqTaskType("message"), false);
  });

  it("maps a perfect reading score to NCLC 9 and a low score to NCLC 3", () => {
    assert.equal(estimateNclcFromRawScore("TCF", "comprehension_ecrite", 6), 9);
    assert.equal(estimateNclcFromRawScore("TCF", "comprehension_ecrite", 0), 3);
    assert.equal(estimateNclcFromRawScore("TEF", "comprehension_ecrite", 4), 7);
    assert.equal(estimateNclcFromRawScore("TEF", "comprehension_ecrite", 5), 8);
  });

  it("scores a selected reading choice against the stored answer key", () => {
    const question = getMcqQuestion("tef-ce-q6b");
    assert.ok(question);
    assert.equal(question.correctChoiceId === "b", true);
    assert.equal("a" === question.correctChoiceId, false);
  });

  it("strips the reading answer key before sending a question to the client", () => {
    const question = getMcqQuestion("tcf-ce-q1a");
    assert.ok(question);
    const publicQuestion = toPublicMcqQuestion(question);
    assert.equal("correctChoiceId" in publicQuestion, false);
    assert.equal(publicQuestion.stimulusType, "text");
    assert.equal(publicQuestion.stimulusContent, question.stimulusContent);
  });
});
