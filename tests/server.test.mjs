import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createAppServer } from "../server.mjs";

let server;
let baseUrl;
let dataDir;

function makePdf(content) {
  const stream = `BT /F1 14 Tf 50 700 Td (${content}) Tj ET`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>",
    `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  for (let index = 0; index < objects.length; index += 1) {
    offsets.push(Buffer.byteLength(pdf));
    pdf += `${index + 1} 0 obj\n${objects[index]}\nendobj\n`;
  }
  const xrefOffset = Buffer.byteLength(pdf);
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  pdf += `${offsets.slice(1).map(offset => `${String(offset).padStart(10, "0")} 00000 n `).join("\n")}\n`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return Buffer.from(pdf);
}

before(async () => {
  dataDir = await mkdtemp(path.join(os.tmpdir(), "tlt-test-"));
  const app = createAppServer({
    dataDir,
    instructorCode: "test-instructor-code",
    allowedOrigins: ["https://recentblockchain.github.io"]
  });
  server = app.server;
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise(resolve => server.close(resolve));
  await rm(dataDir, { recursive: true, force: true });
});

test("serves the student app and an unconfigured course workspace", async () => {
  const [page, alias, course] = await Promise.all([
    fetch(baseUrl),
    fetch(`${baseUrl}/reach.html`),
    fetch(`${baseUrl}/api/course`)
  ]);
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.match(html, /REACH – Responsible Education through Adaptive and Collaborative Human-AI Learning/);
  assert.match(html, /id="syllabus-file"/);
  assert.match(html, /id="materials-step"/);
  assert.match(html, /Publish the course syllabus/);
  assert.equal(alias.status, 200);
  assert.match(await alias.text(), /REACH – Responsible Education through Adaptive and Collaborative Human-AI Learning/);
  assert.equal(course.status, 200);
  const value = await course.json();
  assert.equal(value.courseCode, "");
  assert.equal(value.title, "");
  assert.equal(value.syllabusSource, "");
  assert.equal(value.syllabusText, "");
  assert.equal(value.modules.length, 0);
});

test("provides a health endpoint for hosted service monitoring", async () => {
  const response = await fetch(`${baseUrl}/health`);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: "ok" });
});

test("allows only the configured GitHub Pages origin to call the API", async () => {
  const origin = "https://recentblockchain.github.io";
  const preflight = await fetch(`${baseUrl}/api/course`, {
    method: "OPTIONS",
    headers: {
      origin,
      "access-control-request-method": "POST",
      "access-control-request-headers": "content-type,x-instructor-code"
    }
  });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("access-control-allow-origin"), origin);
  assert.match(preflight.headers.get("access-control-allow-headers"), /x-instructor-code/i);

  const response = await fetch(`${baseUrl}/api/course`, { headers: { origin } });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("access-control-allow-origin"), origin);

  const denied = await fetch(`${baseUrl}/api/course`, {
    method: "OPTIONS",
    headers: {
      origin: "https://untrusted.example",
      "access-control-request-method": "POST"
    }
  });
  assert.equal(denied.status, 403);
  assert.equal(denied.headers.get("access-control-allow-origin"), null);
});

test("requires the instructor code before publishing course content", async () => {
  const response = await fetch(`${baseUrl}/api/course`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ title: "Test", files: [] })
  });
  assert.equal(response.status, 403);
  assert.match((await response.json()).error, /Instructor code/);
});

test("requires a published syllabus before accepting course materials", async () => {
  const response = await fetch(`${baseUrl}/api/course`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-instructor-code": "test-instructor-code" },
    body: JSON.stringify({
      stage: "materials",
      files: [{ name: "module.md", contentBase64: Buffer.from("# Module\nCourse material").toString("base64") }]
    })
  });
  assert.equal(response.status, 409);
  assert.match((await response.json()).error, /Publish the course syllabus/);
});

test("publishes readable course material and grounds the coach reply in it", async () => {
  const syllabus = "# Course Title: Research Methods\nCourse Code: RM 101\nLearning Objectives:\n- Ask a focused question\nCourse Schedule:\nWeek 1 · Define the question\nAssessment Requirements:\nPractice responses are not graded.\nGrading Criteria:\nInstructor criteria are published before assessment.";
  const syllabusResponse = await fetch(`${baseUrl}/api/course`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-instructor-code": "test-instructor-code" },
    body: JSON.stringify({
      stage: "syllabus",
      files: [{ name: "research-methods-syllabus.md", contentBase64: Buffer.from(syllabus).toString("base64") }]
    })
  });
  assert.equal(syllabusResponse.status, 200);
  const syllabusResult = await syllabusResponse.json();
  assert.equal(syllabusResult.course.syllabusSource, "research-methods-syllabus.md");
  assert.equal(syllabusResult.course.modules.length, 0);

  const content = "# Module 1: Learning goals\n\nA careful data workflow begins by defining a useful question and examining the available evidence.";
  const response = await fetch(`${baseUrl}/api/course`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-instructor-code": "test-instructor-code" },
    body: JSON.stringify({
      stage: "materials",
      files: [{ name: "module-1.md", contentBase64: Buffer.from(content).toString("base64") }]
    })
  });
  assert.equal(response.status, 200);
  const published = await response.json();
  assert.equal(published.course.title, "Research Methods");
  assert.equal(published.course.syllabusSource, "research-methods-syllabus.md");
  assert.equal(published.course.courseSchedule, "Week 1 · Define the question");
  assert.equal(published.course.assessmentRequirements, "Practice responses are not graded.");
  assert.equal(published.course.gradingCriteria, "Instructor criteria are published before assessment.");
  assert.match(published.course.modules[0].content, /defining a useful question/);

  const moduleId = published.course.modules[0].id;
  const coach = await fetch(`${baseUrl}/api/coach`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ moduleId, question: "How do I start a research question?" })
  });
  assert.equal(coach.status, 200);
  const reply = await coach.json();
  assert.equal(reply.mode, "local-guided");
  assert.equal(reply.sources[0].source, "module-1.md");
  assert.match(reply.reply, /defining a useful question/);
});

test("infers course identity and syllabus details from an uploaded syllabus", async () => {
  const before = await (await fetch(`${baseUrl}/api/course`)).json();
  const syllabus = [
    "# Course Title",
    "Applied Statistics",
    "Course Code",
    "STAT 230",
    "Instructor: Dr. Lee",
    "",
    "Course Description:",
    "Explore statistical reasoning with real data.",
    "",
    "Learning Objectives:",
    "- Interpret distributions using visual summaries.",
    "- Explain uncertainty in a data-based conclusion.",
    "",
    "Course Schedule:",
    "Week 1: Describing data",
    "Week 2: Sampling and uncertainty",
    "",
    "Assessment Requirements:",
    "Submit the final project with a written reflection.",
    "",
    "Grading Criteria:",
    "Projects 60%; exams 40%."
  ].join("\n");
  const response = await fetch(`${baseUrl}/api/course`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-instructor-code": "test-instructor-code" },
    body: JSON.stringify({
      stage: "syllabus",
      files: [{ name: "STAT_230_Syllabus.md", contentBase64: Buffer.from(syllabus).toString("base64") }]
    })
  });
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.course.title, "Applied Statistics");
  assert.equal(result.course.courseCode, "STAT 230");
  assert.equal(result.course.instructor, "Dr. Lee");
  assert.equal(result.course.metadataSources.title, "syllabus");
  assert.equal(result.course.metadataSources.courseCode, "syllabus");
  assert.match(result.course.description, /statistical reasoning with real data/i);
  assert.equal(result.course.objectives.length, 2);
  assert.match(result.course.courseSchedule, /Week 2: Sampling and uncertainty/);
  assert.match(result.course.assessmentRequirements, /written reflection/);
  assert.match(result.course.gradingCriteria, /Projects 60%/);
  assert.equal(result.course.syllabusText, syllabus);
  assert.equal(result.course.modules.length, before.modules.length);
  assert.equal(result.course.modules.some(module => module.source === "STAT_230_Syllabus.md"), false);
});

test("updates instructor syllabus details without replacing existing modules", async () => {
  const currentResponse = await fetch(`${baseUrl}/api/course`);
  const current = await currentResponse.json();
  const revisedSchedule = "Week 1: Revised course introduction";
  const response = await fetch(`${baseUrl}/api/course`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-instructor-code": "test-instructor-code" },
    body: JSON.stringify({
      stage: "syllabus",
      title: current.title,
      courseCode: current.courseCode,
      instructor: current.instructor,
      description: current.description,
      courseSchedule: revisedSchedule,
      assessmentRequirements: current.assessmentRequirements,
      gradingCriteria: current.gradingCriteria,
      objectives: current.objectives.join("\n"),
      files: []
    })
  });
  assert.equal(response.status, 200);
  const updated = await response.json();
  assert.equal(updated.moduleCount, current.modules.length);
  assert.equal(updated.course.title, current.title);
  assert.equal(updated.course.courseSchedule, revisedSchedule);
  assert.equal(updated.course.metadataSources.courseSchedule, "instructor");
});

test("refreshes syllabus-derived values on replacement while preserving instructor overrides", async () => {
  const current = await (await fetch(`${baseUrl}/api/course`)).json();
  const newSyllabus = "# Course Title: Applied Statistics II\nCourse Code: STAT 231\n\nCourse Description:\nUpdated course overview.";
  const response = await fetch(`${baseUrl}/api/course`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-instructor-code": "test-instructor-code" },
    body: JSON.stringify({
      stage: "syllabus",
      title: current.title,
      courseCode: current.courseCode,
      instructor: current.instructor,
      description: current.description,
      courseSchedule: current.courseSchedule,
      assessmentRequirements: current.assessmentRequirements,
      gradingCriteria: current.gradingCriteria,
      objectives: current.objectives.join("\n"),
      files: [{ name: "updated-syllabus.md", contentBase64: Buffer.from(newSyllabus).toString("base64") }]
    })
  });
  assert.equal(response.status, 200);
  const updated = await response.json();
  assert.equal(updated.course.title, "Applied Statistics II");
  assert.equal(updated.course.courseCode, "STAT 231");
  assert.equal(updated.course.courseSchedule, current.courseSchedule);
  assert.equal(updated.course.metadataSources.courseSchedule, "instructor");
});

test("extracts readable text from uploaded PDF files", async () => {
  const pdf = makePdf("Grounded course evidence");
  const syllabusResponse = await fetch(`${baseUrl}/api/course`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-instructor-code": "test-instructor-code" },
    body: JSON.stringify({
      stage: "syllabus",
      title: "PDF parsing check",
      files: [{ name: "pdf-check-syllabus.txt", contentBase64: Buffer.from("# Course Title: PDF parsing check").toString("base64") }]
    })
  });
  assert.equal(syllabusResponse.status, 200);
  const response = await fetch(`${baseUrl}/api/course`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-instructor-code": "test-instructor-code" },
    body: JSON.stringify({
      stage: "materials",
      files: [{ name: "lesson.pdf", contentBase64: pdf.toString("base64") }]
    })
  });
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.match(result.course.modules[0].content, /Grounded course evidence/);
});

test("rejects empty coaching questions with a clear error", async () => {
  const response = await fetch(`${baseUrl}/api/coach`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ question: "   " })
  });
  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /Write a question/);
});
