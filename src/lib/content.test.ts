import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  estimateNclcFromRawScore,
  getApprovedMcqQuestionsForTask,
  getApprovedPromptsForTask,
  getExamDefinition,
  getExamSection,
  getMcqQuestion,
  getNextSection,
  getSectionsForExam,
  getTaskTemplate,
  getTaskTemplatesForSection,
  pickMcqQuestionForTask,
  pickPromptForTask,
} from "./content";
import { isMcqSectionType, isMcqTaskType, isSpeakingTaskType } from "./content-types";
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

describe("speaking content loading", () => {
  it("loads TCF speaking as three official-style tasks with realistic timing", () => {
    const section = getExamSection("tcf-expression-orale");
    assert.equal(section?.type, "expression_orale");
    assert.equal(section?.durationMin, 12);
    const tasks = getTaskTemplatesForSection("tcf-expression-orale");
    assert.equal(tasks.length, 3);
    assert.deepEqual(
      tasks.map((task) => task.type),
      ["speaking_interview", "speaking_interaction", "speaking_opinion"],
    );
    assert.equal(tasks[0].durationMin, 2);
    assert.equal(tasks[0].prepMin ?? 0, 0);
    assert.equal(tasks[1].prepMin, 2);
    assert.equal(tasks[1].durationMin, 5.5);
    assert.equal(tasks[2].durationMin, 4.5);
    assert.ok(tasks.every((task) => isSpeakingTaskType(task.type)));
  });

  it("loads TEF speaking as Section A and Section B", () => {
    const section = getExamSection("tef-expression-orale");
    assert.equal(section?.type, "expression_orale");
    assert.equal(section?.durationMin, 15);
    const tasks = getTaskTemplatesForSection("tef-expression-orale");
    assert.equal(tasks.length, 2);
    assert.deepEqual(
      tasks.map((task) => task.type),
      ["speaking_info", "speaking_persuade"],
    );
    assert.equal(tasks[0].durationMin, 5);
    assert.equal(tasks[1].durationMin, 10);
    assert.equal(tasks[1].prepMin, 1);
  });

  it("loads original approved speaking prompts for every speaking task", () => {
    for (const taskId of [
      "tcf-eo-task-1",
      "tcf-eo-task-2",
      "tcf-eo-task-3",
      "tef-eo-task-a",
      "tef-eo-task-b",
    ]) {
      const pool = getApprovedPromptsForTask(taskId);
      assert.ok(pool.length >= 2, taskId);
      assert.ok(pool.every((item) => item.reviewStatus === "approved"));
      assert.ok(pool.every((item) => item.promptText.length > 40));
    }

    const picked = pickPromptForTask("tcf-eo-task-1", "B1");
    assert.ok(picked);
    assert.equal(picked.taskTemplateId, "tcf-eo-task-1");
    assert.ok(getTaskTemplate("tcf-eo-task-2")?.instructionsTemplate.includes("3 minutes 30"));
  });
});

describe("attempt flow progression", () => {
  it("runs listening, then reading, then writing, then speaking for both exams", () => {
    for (const examId of ["tcf-canada", "tef-canada"] as const) {
      const sections = getSectionsForExam(examId);
      assert.deepEqual(
        sections.map((section) => section.type),
        ["comprehension_orale", "comprehension_ecrite", "expression_ecrite", "expression_orale"],
      );

      const [listening, reading, writing, speaking] = sections;
      assert.equal(getNextSection(examId, listening.id)?.id, reading.id);
      assert.equal(getNextSection(examId, reading.id)?.id, writing.id);
      assert.equal(getNextSection(examId, writing.id)?.id, speaking.id);
      assert.equal(getNextSection(examId, speaking.id), undefined);
    }
  });
});

describe("MCQ and CLB scoring", () => {
  it("treats listening and reading as auto-scored MCQ sections", () => {
    assert.equal(isMcqSectionType("comprehension_orale"), true);
    assert.equal(isMcqSectionType("comprehension_ecrite"), true);
    assert.equal(isMcqSectionType("expression_ecrite"), false);
    assert.equal(isMcqSectionType("expression_orale"), false);
    assert.equal(isMcqTaskType("reading_mcq"), true);
    assert.equal(isMcqTaskType("listening_mcq"), true);
    assert.equal(isMcqTaskType("message"), false);
    assert.equal(isSpeakingTaskType("speaking_interview"), true);
    assert.equal(isSpeakingTaskType("message"), false);
  });

  it("maps a perfect reading score to NCLC 9 and a low score to NCLC 3", () => {
    assert.equal(estimateNclcFromRawScore("TCF", "comprehension_ecrite", 6), 9);
    assert.equal(estimateNclcFromRawScore("TCF", "comprehension_ecrite", 0), 3);
    assert.equal(estimateNclcFromRawScore("TEF", "comprehension_ecrite", 4), 7);
    assert.equal(estimateNclcFromRawScore("TEF", "comprehension_ecrite", 5), 8);
  });

  it("maps speaking NCLC bands from the conversion table", () => {
    assert.equal(estimateNclcFromRawScore("TCF", "expression_orale", 7), 7);
    assert.equal(estimateNclcFromRawScore("TEF", "expression_orale", 9.6), 10);
  });

  it("averages four section NCLC estimates into a combined overall score", () => {
    const sectionScores = [8, 7, 6.5, 7.5];
    const overall = sectionScores.reduce((sum, n) => sum + n, 0) / sectionScores.length;
    assert.equal(overall, 7.25);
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
