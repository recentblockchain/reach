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
  const app = createAppServer({ dataDir, instructorCode: "test-instructor-code" });
  server = app.server;
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise(resolve => server.close(resolve));
  await rm(dataDir, { recursive: true, force: true });
});

test("serves the student app and a sample course", async () => {
  const [page, course] = await Promise.all([fetch(baseUrl), fetch(`${baseUrl}/api/course`)]);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /REACH – Responsible Education through Adaptive and Collaborative Human-AI Learning/);
  assert.equal(course.status, 200);
  const value = await course.json();
  assert.equal(value.courseCode, "CMPSC 348");
  assert.ok(value.modules.length > 0);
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

test("publishes readable course material and grounds the coach reply in it", async () => {
  const content = "# Module 1: Learning goals\n\nA careful data workflow begins by defining a useful question and examining the available evidence.";
  const response = await fetch(`${baseUrl}/api/course`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-instructor-code": "test-instructor-code" },
    body: JSON.stringify({
      title: "Research Methods",
      courseCode: "RM 101",
      objectives: "Ask a focused question",
      courseSchedule: "Week 1 · Define the question",
      assessmentRequirements: "Practice responses are not graded.",
      gradingCriteria: "Instructor criteria are published before assessment.",
      files: [{ name: "module-1.md", contentBase64: Buffer.from(content).toString("base64") }]
    })
  });
  assert.equal(response.status, 200);
  const published = await response.json();
  assert.equal(published.course.title, "Research Methods");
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

test("extracts readable text from uploaded PDF files", async () => {
  const pdf = makePdf("Grounded course evidence");
  const response = await fetch(`${baseUrl}/api/course`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-instructor-code": "test-instructor-code" },
    body: JSON.stringify({
      title: "PDF parsing check",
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
