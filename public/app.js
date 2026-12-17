const state = {
  course: null,
  config: { aiReady: false },
  view: "dashboard",
  selectedModuleId: null,
  assessmentType: "multiple-choice",
  assessmentMode: "written",
  assessmentAnswer: "",
  assessmentSelection: null,
  assessmentResult: null,
  chat: [],
  activityHints: {},
  progress: null,
  toastTimer: null,
  syncWarningShown: false
};
const productTitle = "REACH – Responsible Education through Adaptive and Collaborative Human-AI Learning";

function apiUrl(path) {
  const base = (window.REACH_API_BASE_URL ?? "").replace(/\/+$/, "");
  return `${base}${path}`;
}

const viewNames = {
  dashboard: "Dashboard",
  syllabus: "Syllabus",
  assessments: "Assessment Center",
  modules: "Modules",
  coach: "AI Coach",
  activities: "Activities",
  capstone: "Capstone Project",
  progress: "Progress"
};
const moduleRouteViews = new Set(["modules", "assessments", "coach", "activities"]);
function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
}

function textBlock(value, className = "") {
  return `<div${className ? ` class="${className}"` : ""}>${escapeHtml(value).replace(/\r?\n/g, "<br>")}</div>`;
}

function courseModules() {
  return state.course?.modules ?? [];
}

function selectedModule() {
  return courseModules().find(module => module.id === state.selectedModuleId) ?? courseModules()[0] ?? null;
}

function todayKey() {
  return new Date().toISOString().slice(0, 10);
}

function defaultProgress() {
  return {
    completedModules: [],
    completedPhases: [],
    completedActivities: [],
    reflections: {},
    quizPoints: 0,
    assessments: 0,
    lastActiveDate: "",
    streak: 0
  };
}

function progressKey(name) {
  return `tlt.progress.${name.trim().toLowerCase() || "learner"}`;
}

function loadProgress(name = studentName()) {
  try {
    const saved = JSON.parse(localStorage.getItem(progressKey(name)) || "null");
    return { ...defaultProgress(), ...(saved && typeof saved === "object" ? saved : {}) };
  } catch {
    return defaultProgress();
  }
}

function studentName() {
  return document.querySelector("#student-name").value.trim() || "Learner";
}

function saveProgress() {
  try {
    localStorage.setItem(progressKey(studentName()), JSON.stringify(state.progress));
  } catch {
    showToast("Progress could not be saved in this browser. Check available local storage.");
  }
}

function recordLearningActivity() {
  const today = todayKey();
  const previous = state.progress.lastActiveDate;
  if (previous !== today) {
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    state.progress.streak = previous === yesterday.toISOString().slice(0, 10) ? state.progress.streak + 1 : 1;
    state.progress.lastActiveDate = today;
  }
  saveProgress();
}

function coursePercent() {
  const total = courseModules().length + capstonePhases().length;
  const completedModules = courseModules().filter(module => state.progress.completedModules.includes(module.id)).length;
  const completedPhases = capstonePhases().filter(phase => state.progress.completedPhases.includes(phase.id)).length;
  return total ? Math.round(((completedModules + completedPhases) / total) * 100) : 0;
}

function activeDays() {
  const day = new Date().getDay();
  return ["M", "T", "W", "T", "F", "S", "S"].map((label, index) => {
    const todayIndex = (day + 6) % 7;
    return `<div class="streak-day${index === todayIndex && state.progress.lastActiveDate === todayKey() ? " active" : ""}"><span>${index === todayIndex && state.progress.lastActiveDate === todayKey() ? "✓" : "·"}</span>${label}</div>`;
  }).join("");
}

function updateShell() {
  const course = state.course;
  if (!course) return;
  const courseTitle = course.title || "Course not published yet";
  document.querySelector("#sidebar-course-title").textContent = courseTitle;
  document.querySelector("#sidebar-course-code").textContent = course.courseCode || "Upload content to begin";
  document.querySelector("#current-course").textContent = course.courseCode || "Course workspace";
  document.querySelector("#footer-course").textContent = `${courseModules().length} learning module${courseModules().length === 1 ? "" : "s"}`;
  document.querySelector("#module-nav-count").textContent = courseModules().length;
  document.querySelector("#current-crumb").textContent = viewNames[state.view];
  document.querySelector("#student-avatar").textContent = studentName().slice(0, 1).toUpperCase();
  document.querySelectorAll(".nav-item").forEach(link => link.classList.toggle("active", link.dataset.view === state.view));
  document.title = `${viewNames[state.view]} · ${course.title || "Course not published"} · ${productTitle}`;
  const status = document.querySelector("#coach-status");
  status.classList.toggle("local", !state.config.aiReady);
  status.innerHTML = `<span class="status-dot"></span>${state.config.aiReady ? "AI coach ready" : "Local guided coach"}`;
}

function pageHeading(kicker, title, description, actions = "") {
  return `<div class="page-heading"><div><div class="page-kicker">${escapeHtml(kicker)}</div><h1>${escapeHtml(title)}</h1><p>${escapeHtml(description)}</p></div>${actions ? `<div class="heading-actions">${actions}</div>` : ""}</div>`;
}

function moduleRow(module, index) {
  const done = state.progress.completedModules.includes(module.id);
  return `<div class="module-row"><span class="module-number">${String(index + 1).padStart(2, "0")}</span><div class="module-main"><strong>${escapeHtml(module.title)}</strong><small>${escapeHtml(module.source || "Course material")}</small></div><span class="checkmark${done ? " done" : ""}">${done ? "✓" : "·"}</span><button class="text-link" type="button" data-action="open-module" data-id="${escapeHtml(module.id)}">Study</button></div>`;
}

function renderDashboard() {
  const modules = courseModules();
  const hasSyllabus = Boolean(state.course.syllabusSource);
  const completed = modules.filter(module => state.progress.completedModules.includes(module.id)).length;
  const percent = coursePercent();
  const nextModule = modules.find(module => !state.progress.completedModules.includes(module.id)) ?? modules[0];
  const emptyTitle = hasSyllabus ? "Syllabus published; course materials are next" : "Course content will appear here";
  const emptyMessage = hasSyllabus
    ? `Your instructor published ${state.course.syllabusSource}. Modules and activities will appear after course materials are uploaded.`
    : "Ask your instructor to publish the syllabus first, then the course materials.";
  const welcomeMessage = modules.length
    ? "Build understanding one idea at a time. Your course materials and progress are ready when you are."
    : hasSyllabus
      ? "Your instructor has published the syllabus. Course materials are the next step before learning activities begin."
      : "Your instructor will publish the syllabus first, then add course materials that shape your learning space.";
  const welcomeAction = nextModule
    ? `<button class="button welcome-action" type="button" data-action="open-module" data-id="${escapeHtml(nextModule.id)}">${completed ? "Continue learning" : "Start learning"} <span>→</span></button>`
    : `<a class="button welcome-action" href="#syllabus">View syllabus status <span>→</span></a>`;
  return `
    <section class="welcome-banner">
      <div class="welcome-copy"><span class="eyebrow">YOUR LEARNING SPACE</span><h1>Good ${new Date().getHours() < 12 ? "morning" : new Date().getHours() < 18 ? "afternoon" : "evening"}, ${escapeHtml(studentName())}.</h1><p>${escapeHtml(welcomeMessage)}</p></div>
      ${welcomeAction}
    </section>
    <section class="metric-grid" aria-label="Course progress summary">
      <div class="card metric-card"><span class="metric-icon">▦</span><div class="metric-copy"><small>Modules completed</small><strong>${completed}<span class="muted"> / ${modules.length}</span></strong><span>Keep building momentum</span></div></div>
      <div class="card metric-card"><span class="metric-icon teal">✓</span><div class="metric-copy"><small>Practice points</small><strong>${state.progress.quizPoints}</strong><span>From ungraded practice</span></div></div>
      <div class="card metric-card"><span class="metric-icon gold">✦</span><div class="metric-copy"><small>Learning streak</small><strong>${state.progress.streak}<span class="muted"> day${state.progress.streak === 1 ? "" : "s"}</span></strong><span>One focused step counts</span></div></div>
      <div class="card metric-card"><span class="metric-icon purple">◔</span><div class="metric-copy"><small>Course progress</small><strong>${percent}%</strong><span>Modules and project phases</span></div></div>
    </section>
    <div class="dashboard-grid">
      <section class="card card-pad"><div class="card-title-row"><div><h2>Course modules</h2><p>${modules.length ? "Pick up where you left off." : hasSyllabus ? "The syllabus is ready; course materials are not published yet." : "Your instructor has not published the syllabus yet."}</p></div><a class="text-link" href="#modules">View all →</a></div>
        <div class="course-progress"><span>Overall course progress</span><strong>${percent}%</strong></div><div class="progress-track"><div class="progress-fill" style="width:${percent}%"></div></div>
        <div class="module-list" style="margin-top:14px">${modules.slice(0, 4).map(moduleRow).join("") || `<div class="empty-state"><strong>${escapeHtml(emptyTitle)}</strong>${escapeHtml(emptyMessage)}</div>`}</div>
      </section>
      <aside><div class="card coach-promo"><span class="coach-icon">✳</span><h3>${modules.length ? "Need a thinking partner?" : hasSyllabus ? "Course materials are next" : "Course setup is in progress"}</h3><p>${modules.length ? "Ask a course-grounded question. The coach helps you work through your reasoning instead of doing the work for you." : hasSyllabus ? "The instructor has published the syllabus. Course-grounded coaching will be available when learning materials are uploaded." : "Your instructor will publish the syllabus first, followed by course materials and course-specific activities."}</p>${modules.length ? `<button class="button button-primary" type="button" data-action="open-coach">Talk to the AI Coach <span>→</span></button>` : `<a class="button button-primary" href="#syllabus">View the syllabus <span>→</span></a>`}</div>
        <div class="card streak-card"><div class="card-title-row"><div><h2>Your learning rhythm</h2><p>Small steps add up.</p></div><span class="tag">${state.progress.streak} day streak</span></div><div class="streak-days">${activeDays()}</div></div>
      </aside>
    </div>`;
}

function renderSyllabus() {
  const course = state.course;
  const objectives = course.objectives ?? [];
  return `${pageHeading("COURSE OVERVIEW", "Syllabus", "Your course guide, learning objectives, and source materials—all in one place.", `<button class="button" type="button" data-action="manage-course">＋ Manage course content</button>`)}
    <div class="two-column">
      <div>
        <section class="syllabus-hero"><span class="tag blue">${escapeHtml(course.courseCode || "COURSE")}</span><h2>${escapeHtml(course.title || "Course not published yet")}</h2><p>${escapeHtml(course.description || "Your instructor's uploaded syllabus and course materials will appear here after publication.")}</p>${course.instructor ? `<p style="margin-top:12px">Instructor · ${escapeHtml(course.instructor)}</p>` : ""}</section>
        <section class="card card-pad" style="margin-top:15px"><div class="card-title-row"><div><h2>Uploaded syllabus</h2><p>${course.syllabusSource ? `Source: ${escapeHtml(course.syllabusSource)}` : "Waiting for the instructor to publish the syllabus."}</p></div></div><div class="source-preview">${escapeHtml(course.syllabusText || "The instructor's syllabus will appear here after step 1 is complete.")}</div></section>
        <section class="card card-pad" style="margin-top:15px"><div class="card-title-row"><div><h2>Course learning objectives</h2><p>Instructor-published objectives from the course syllabus.</p></div></div>${objectives.length ? `<ul class="objective-list">${objectives.map(item => `<li>${escapeHtml(item)}</li>`).join("")}</ul>` : `<p class="muted small">No learning objectives found yet. Upload a syllabus with an objectives section or add them in the instructor workspace.</p>`}</section>
        <section class="card card-pad" style="margin-top:15px"><div class="card-title-row"><div><h2>Course schedule and milestones</h2><p>Dates and checkpoints shared by your instructor.</p></div></div><div class="source-preview">${escapeHtml(course.courseSchedule || "No schedule has been published. The module list shows the recommended learning sequence.")}</div></section>
        <section class="card card-pad" style="margin-top:15px"><div class="card-title-row"><div><h2>Assessment expectations</h2><p>Instructor-published requirements and grading information.</p></div></div><div class="source-preview">${escapeHtml(course.assessmentRequirements || "No assessment requirements have been published.")}</div><h3 style="margin:15px 0 7px;font-size:12px">Grading criteria</h3><div class="source-preview">${escapeHtml(course.gradingCriteria || "No grading criteria have been published. Confirm expectations with your instructor.")}</div></section>
        <section class="card card-pad" style="margin-top:15px"><div class="card-title-row"><div><h2>Published course materials</h2><p>Each module links back to an instructor-provided source.</p></div><span class="tag">${courseModules().length} modules</span></div>
          <div>${[...new Set(courseModules().map(module => module.source))].map(source => `<span class="file-chip">▤ ${escapeHtml(source)}</span>`).join("") || `<p class="muted small">No source files have been published yet.</p>`}</div></section>
      </div>
      <aside class="card card-pad"><div class="card-title-row"><div><h2>Learning roadmap</h2><p>Move through the material at your own pace.</p></div></div><div class="schedule-list">${courseModules().map((module, index) => `<div class="schedule-row"><span class="schedule-num">${String(index + 1).padStart(2, "0")}</span><div><strong>${escapeHtml(module.title)}</strong><small>${state.progress.completedModules.includes(module.id) ? "Completed" : "Ready to explore"}</small></div></div>`).join("") || `<p class="muted small">Your learning roadmap will appear when materials are published.</p>`}</div></aside>
    </div>`;
}

function moduleCard(module, index) {
  const done = state.progress.completedModules.includes(module.id);
  return `<article class="card module-card"><div class="module-card-top"><span class="tag blue">MODULE ${String(index + 1).padStart(2, "0")}</span><span class="tag ${done ? "green" : ""}">${done ? "Completed" : "In progress"}</span></div><h3>${escapeHtml(module.title)}</h3><p>${escapeHtml(module.source)}</p><div class="module-snippet">${escapeHtml(module.content.slice(0, 210))}${module.content.length > 210 ? "…" : ""}</div><div class="module-card-footer"><span class="muted small">${Math.max(1, Math.ceil(module.content.split(/\s+/).length / 180))} min read</span><button class="button" type="button" data-action="open-module" data-id="${escapeHtml(module.id)}">${done ? "Review module" : "Open module"} →</button></div></article>`;
}

function renderModuleDetail(module) {
  const index = courseModules().indexOf(module);
  const done = state.progress.completedModules.includes(module.id);
  return `${pageHeading(`MODULE ${String(index + 1).padStart(2, "0")}`, module.title, `Source: ${module.source}`, `<button class="button" type="button" data-action="back-modules">← All modules</button>`)}
    <div class="two-column">
      <article class="card card-pad"><div class="card-title-row"><div><h2>Course material</h2><p>Read the selected source and notice what questions it raises.</p></div><span class="tag blue">Instructor source</span></div><div class="source-preview">${escapeHtml(module.content)}</div>
        <div class="activity-actions"><button class="button button-primary" type="button" data-action="toggle-module-complete" data-id="${escapeHtml(module.id)}">${done ? "✓ Completed · mark for review" : "Mark module complete"}</button><button class="button" type="button" data-action="module-coach" data-id="${escapeHtml(module.id)}">Ask the coach about this →</button></div></article>
      <aside class="card card-pad"><div class="card-title-row"><div><h2>Try active recall</h2><p>Close the notes and say the key idea in your own words.</p></div></div><div class="coach-promo"><span class="coach-icon">✳</span><h3>Make it your own</h3><p>Which claim in this reading is easiest to explain? Which one would you want to test with an example?</p><button class="button button-primary" type="button" data-action="open-coach">Discuss this module</button></div>
        <div class="grade-note" style="margin-top:14px">Use the source title above if you cite this material in your work.</div></aside>
    </div>`;
}

function buildQuiz(module) {
  const sentences = module.content.split(/(?<=[.!?])\s+/).map(item => item.trim()).filter(item => item.length >= 35 && item.length <= 280);
  const answer = sentences[0] ?? module.content.slice(0, 220);
  const distractors = [
    "The best approach is to skip checking assumptions and use the first result.",
    "A model's output should always be treated as certain, regardless of context.",
    "The course material recommends avoiding evidence when making a decision."
  ].filter(item => item !== answer);
  const options = [answer, ...distractors.slice(0, 3)].sort((a, b) => {
    const key = `${module.id}:quiz:${a}`;
    return hashNumber(key) - hashNumber(`${module.id}:quiz:${b}`);
  });
  return { question: `Which statement is supported by the assigned material in “${module.title}”?`, answer, options };
}

function hashNumber(value) {
  let hash = 0;
  for (const char of value) hash = ((hash << 5) - hash + char.charCodeAt(0)) | 0;
  return Math.abs(hash);
}

function renderAssessment() {
  const module = selectedModule();
  const actions = `<button class="button" type="button" data-action="new-assessment">↻ New practice</button>`;
  if (!module) {
    const message = state.course.syllabusSource
      ? "The syllabus is published. Practice questions will be generated from course materials after the instructor completes step 2."
      : "Ask your instructor to publish the syllabus first, then course materials. Practice questions will use those sources.";
    return `${pageHeading("PRACTICE", "Assessment Center", "Practice adapts to your instructor's published course materials.")}<div class="empty-state"><strong>Assessment practice is not ready yet</strong>${escapeHtml(message)}</div>`;
  }
  const quiz = buildQuiz(module);
  const typeNames = {
    "multiple-choice": "Multiple choice",
    "short-answer": "Short response",
    "long-answer": "Long response",
    "python-fill": "Python fill-in-the-blank"
  };
  const practiceQuestion = {
    "multiple-choice": quiz.question,
    "short-answer": `In 2–3 sentences, explain one central idea from “${module.title}” and connect it to a detail in the course material.`,
    "long-answer": `Develop an evidence-based explanation of how two ideas from “${module.title}” relate. What source details support your reasoning?`,
    "python-fill": `Complete the Python line with one key concept from “${module.title}”. Use a quoted string, then explain why you chose it.`
  }[state.assessmentType];
  const pythonPrompt = state.assessmentType === "python-fill"
    ? `<pre class="source-preview" style="margin-top:10px">concept = ____\nprint(concept)</pre>`
    : "";
  const answerControls = state.assessmentType === "multiple-choice"
    ? `<div class="quiz-options">${quiz.options.map((option, index) => `<button class="quiz-option${state.assessmentSelection === index ? " chosen" : ""}" type="button" data-action="choose-answer" data-index="${index}">${String.fromCharCode(65 + index)}. ${escapeHtml(option)}</button>`).join("")}</div>`
    : `<textarea id="assessment-answer" placeholder="${state.assessmentType === "python-fill" ? "Write the missing line or explain what belongs in the blank…" : "Write your response here…"}">${escapeHtml(state.assessmentAnswer)}</textarea>${state.assessmentMode === "voice" ? `<button class="button" style="margin-top:8px" type="button" data-action="assessment-speak">🎙 Dictate response</button>` : ""}`;
  let feedback = "";
  if (state.assessmentResult) feedback = `<div class="feedback-box${state.assessmentResult.warning ? " warning" : ""}">${escapeHtml(state.assessmentResult.text)}</div>`;
  return `${pageHeading("LOW-STAKES PRACTICE", "Assessment Center", "Choose a format, try a question, and use the feedback to plan your next step. These activities are practice—not grades.", actions)}
    <div class="assessment-layout"><section class="card card-pad"><div class="card-title-row"><div><h2>Choose your practice format</h2><p>Practice with content from the course.</p></div><span class="tag">${escapeHtml(typeNames[state.assessmentType])}</span></div>
        <div class="assessment-options">${Object.entries(typeNames).map(([id, name]) => `<button class="assessment-option${state.assessmentType === id ? " selected" : ""}" type="button" data-action="assessment-type" data-type="${id}"><strong>${escapeHtml(name)}</strong><small>${id === "multiple-choice" ? "Check what you recognize" : id === "python-fill" ? "Complete a code-related idea" : "Explain your understanding"}</small></button>`).join("")}</div>
        <label class="select-label" for="assessment-module">Course module</label><select class="select-control" id="assessment-module">${courseModules().map(item => `<option value="${escapeHtml(item.id)}"${module.id === item.id ? " selected" : ""}>${escapeHtml(item.title)}</option>`).join("")}</select>
        ${state.assessmentType !== "multiple-choice" ? `<div class="assessment-options" style="grid-template-columns:repeat(2,minmax(0,1fr));margin-bottom:13px"><button class="assessment-option${state.assessmentMode === "written" ? " selected" : ""}" type="button" data-action="assessment-mode" data-mode="written"><strong>Written response</strong><small>Type your thinking</small></button><button class="assessment-option${state.assessmentMode === "voice" ? " selected" : ""}" type="button" data-action="assessment-mode" data-mode="voice"><strong>Voice response</strong><small>Dictate with your microphone</small></button></div>` : ""}
        <div class="question-box"><h3>${escapeHtml(practiceQuestion)}</h3><p>Use your own reasoning, then check the source citation below.</p>${pythonPrompt}${answerControls}${feedback}<div class="activity-actions">${state.assessmentType === "multiple-choice" ? `<button class="button button-primary" type="button" data-action="submit-quiz">Check response</button>` : `<button class="button button-primary" type="button" data-action="submit-written">Reflect on response</button>`}<span class="muted small">Source: ${escapeHtml(module.source)}</span></div></div>
      </section>
      <aside class="card card-pad"><div class="card-title-row"><div><h2>What this is—and isn't</h2><p>Support your learning, not high-stakes grading.</p></div></div><div class="grade-note">This practice check is not a grade. Short and long responses receive a reflection prompt, not an automated correctness score.</div><h3 style="margin:15px 0 7px;font-size:12px">Instructor requirements</h3><div class="source-preview">${escapeHtml(state.course.assessmentRequirements || "No additional assessment requirements have been published.")}</div><div class="schedule-list" style="margin-top:16px"><div class="schedule-row"><span class="schedule-num">1</span><div><strong>Try from memory</strong><small>Start before opening the notes.</small></div></div><div class="schedule-row"><span class="schedule-num">2</span><div><strong>Check the source</strong><small>Confirm which idea supports you.</small></div></div><div class="schedule-row"><span class="schedule-num">3</span><div><strong>Revise your thinking</strong><small>Keep the useful questions.</small></div></div></div></aside>
    </div>`;
}

function renderModules() {
  if (state.selectedModuleId) {
    const module = selectedModule();
    if (module) return renderModuleDetail(module);
  }
  const modules = courseModules();
  return `${pageHeading("COURSE CONTENT", "Modules", "Work through instructor-selected readings and activities at your own pace.", `<button class="button" type="button" data-action="manage-course">＋ Upload material</button>`)}
    ${modules.length ? `<div class="module-grid">${modules.map(moduleCard).join("")}</div>` : `<div class="empty-state"><strong>${state.course.syllabusSource ? "Course materials are the next step" : "The syllabus is required first"}</strong>${state.course.syllabusSource ? `Your instructor has published ${escapeHtml(state.course.syllabusSource)}. Modules will appear here after the course materials are uploaded.` : "Ask your instructor to publish the syllabus, then add the course materials that will become student modules."}</div>`}`;
}

function coachWelcome() {
  const module = selectedModule();
  const message = module
    ? `Hi ${studentName()}! I’m your course learning coach. I’ll help you reason through ${module.title} using your course sources. What are you working on?`
    : `Hi ${studentName()}! I’m ready to help once your instructor publishes course materials.`;
  if (!state.chat.length) state.chat.push({ role: "assistant", content: message, sources: [] });
}

function renderCoach() {
  if (!courseModules().length) {
    const message = state.course.syllabusSource
      ? "The syllabus is available. The AI Coach will use course sources after the instructor uploads the learning materials."
      : "Ask your instructor to publish the syllabus first, then the course materials. The AI Coach will ground its help in those sources.";
    return `${pageHeading("YOUR STUDY PARTNER", "AI Coach", "Course-grounded guidance becomes available when materials are published.")}<div class="empty-state"><strong>The course coach is waiting for course materials</strong>${escapeHtml(message)}</div>`;
  }
  coachWelcome();
  const module = selectedModule();
  const messages = state.chat.map((message, index) => `<div class="chat-message ${message.role === "user" ? "user" : ""}">${textBlock(message.content)}${message.sources?.length ? `<div class="source-card"><strong>Course source · ${escapeHtml(message.sources[0].module)}</strong><p>${escapeHtml(message.sources[0].source)} · ${escapeHtml(message.mode === "provider" ? "AI-supported response" : "Local guided coach")}</p>${message.sources[0].excerpts?.[0] ? `<p>${escapeHtml(message.sources[0].excerpts[0].slice(0, 220))}</p>` : ""}</div>` : ""}${message.role === "assistant" ? `<div class="message-tools"><button class="text-action" type="button" data-action="read-message" data-index="${index}">🔊 Read aloud</button></div>` : ""}</div>`).join("");
  return `${pageHeading("YOUR STUDY PARTNER", "AI Coach", "Ask a question, share your reasoning, and get a source-linked next step.", `<button class="button" type="button" data-action="clear-chat">＋ New conversation</button>`)}
    <div class="coach-layout"><section class="card chat-panel"><div class="chat-header"><span class="coach-icon">✳</span><div><h2>Course-grounded learning coach</h2><p>${state.config.aiReady ? `Model: ${escapeHtml(state.config.aiModel)}` : "Local mode · no external AI service configured"}</p></div></div>
        <div class="chat-messages" id="chat-messages">${messages}</div>
        <form class="chat-compose" id="coach-form"><div class="coach-context"><span>Using: ${escapeHtml(module?.title ?? "No module selected")}</span><select id="coach-module" aria-label="Choose course module" class="select-control" style="width:auto;margin:0;padding:5px 8px">${courseModules().map(item => `<option value="${escapeHtml(item.id)}"${module?.id === item.id ? " selected" : ""}>${escapeHtml(item.title)}</option>`).join("")}</select></div>
          <div class="compose-row"><textarea id="coach-input" class="coach-input" rows="1" maxlength="2000" placeholder="What are you trying to understand?"></textarea><button class="icon-button" type="button" data-action="coach-voice" aria-label="Dictate your question">🎙</button><button class="send-button" id="coach-send" type="submit" aria-label="Send question">↑</button></div><div class="muted small" style="margin:7px 2px 0">Avoid including personal or sensitive information. Your course passage and question go to your instructor's configured model only when AI is enabled.</div>
        </form></section>
      <aside class="coach-sidebar"><div class="card coach-side-card"><h3>How the learning team works</h3><p>Course retrieval → Socratic guidance → evidence check. Responses use your uploaded course material and point back to its source.</p><div class="coach-step"><span>01</span> Find a relevant source passage</div><div class="coach-step"><span>02</span> Offer a manageable next step</div><div class="coach-step"><span>03</span> Check that guidance stays grounded</div></div>
        <div class="card coach-side-card"><h3>Helpful ways to ask</h3><div class="coach-step"><span>↗</span> “Can you give me a smaller first step?”</div><div class="coach-step"><span>↗</span> “Here is my reasoning—what should I check?”</div><div class="coach-step"><span>↗</span> “Which course idea applies to this example?”</div></div>
        <div class="grade-note">${state.config.aiReady ? `Configured model: ${escapeHtml(state.config.aiModel)}. Follow your instructor's data and AI-use policy.` : "Offline coach mode uses course retrieval and guided study prompts. Configure a trusted model endpoint on the teaching computer for live AI responses."}</div>
      </aside></div>`;
}

function activityFor(module, index) {
  const prompts = [
    "Explain one important idea from this module as if you were teaching it to a classmate.",
    "Choose a real or imagined example. Which course concept would help you analyze it?",
    "What assumption would you want to check before applying this idea?"
  ];
  return { id: `${module.id}-activity-${index + 1}`, title: ["Explain it simply", "Apply an idea", "Check an assumption"][index], prompt: prompts[index], module };
}

function renderActivities() {
  const activities = courseModules().flatMap(module => [0, 1, 2].map(index => activityFor(module, index)));
  if (!activities.length) {
    const message = state.course.syllabusSource
      ? "Your instructor published the syllabus. Course-specific activities will appear after the course materials are uploaded."
      : "Ask your instructor to publish the syllabus first, then add course materials to create activities.";
    return `${pageHeading("PRACTICE & REFLECTION", "Activities", "Try course-specific challenges and use evidence from your instructor's materials.")}<div class="empty-state"><strong>Activities are waiting for course materials</strong>${escapeHtml(message)}</div>`;
  }
  return `${pageHeading("PRACTICE & REFLECTION", "Activities", "Try a short challenge, unlock progressive hints, and reveal course evidence when you are ready.", `<a class="button" href="#assessments">Go to assessments →</a>`)}
    <div class="activity-list">${activities.slice(0, 12).map(activity => {
      const step = state.activityHints[activity.id] ?? 0;
      const excerpt = activity.module.content.split(/\n{2,}/).find(Boolean) || activity.module.content;
      return `<article class="card activity-card"><div class="activity-card-head"><div><span class="tag blue">${escapeHtml(activity.module.title)}</span><h3 style="margin-top:9px">${escapeHtml(activity.title)}</h3><p>${escapeHtml(activity.prompt)}</p></div><span class="tag">${step >= 3 ? "Evidence unlocked" : `Hint ${step} / 3`}</span></div>
        ${step >= 1 ? `<div class="hint-stage"><strong>Hint 1 · Start small</strong><br>Put the main idea into your own words. What is the question asking you to notice?</div>` : ""}
        ${step >= 2 ? `<div class="hint-stage"><strong>Hint 2 · Find a connection</strong><br>Look for a course term or phrase that connects your example to the module.</div>` : ""}
        ${step >= 3 ? `<div class="solution-stage"><strong>Example evidence · ${escapeHtml(activity.module.source)}</strong><br>One source-grounded way to begin: “${escapeHtml(excerpt.slice(0, 700))}”<br><br>Use this evidence to explain the idea in your own words and connect it to the activity prompt.</div>` : ""}
        <div class="activity-actions">${step < 3 ? `<button class="button button-primary" type="button" data-action="activity-hint" data-id="${escapeHtml(activity.id)}">Show next hint</button>` : `<button class="button button-primary" type="button" data-action="complete-activity" data-id="${escapeHtml(activity.id)}"${state.progress.completedActivities.includes(activity.id) ? " disabled" : ""}>${state.progress.completedActivities.includes(activity.id) ? "✓ Reflection complete" : "Mark reflection done"}</button>`}<button class="button" type="button" data-action="activity-coach" data-module="${escapeHtml(activity.module.id)}">Discuss with coach</button></div></article>`;
    }).join("") || `<div class="empty-state"><strong>Activities will appear after upload</strong>Your instructor can publish reading material to create course-specific practice.</div>`}</div>`;
}

function capstonePhases() {
  const course = state.course ?? {};
  const objectives = course.objectives ?? [];
  const modules = courseModules();
  const milestones = (course.courseSchedule ?? "").split(/\r?\n/).map(item => item.trim()).filter(Boolean);
  const phaseId = (title, index) => `${index}:${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;

  if (milestones.length) {
    return milestones.map((title, index) => ({
      id: phaseId(title, index),
      title,
      desc: `Use the published course materials${modules.length ? `, especially “${modules[Math.min(index, modules.length - 1)].title}”` : ""} to work toward this instructor milestone${objectives[index] ? ` and practice the objective “${objectives[index]}”` : ""}.`,
      deliverable: "Milestone reflection"
    }));
  }
  if (objectives.length) {
    return objectives.map((objective, index) => ({
      id: phaseId(objective, index),
      title: `Learning objective ${index + 1}`,
      desc: `Use evidence${modules.length ? ` from “${modules[index % modules.length].title}”` : " from your course materials"} to demonstrate this objective: ${objective}`,
      deliverable: "Evidence and reflection"
    }));
  }
  return [];
}

function renderCapstone() {
  const phases = capstonePhases();
  const done = phases.filter(phase => state.progress.completedPhases.includes(phase.id)).length;
  const phaseProgress = phases.length ? Math.round(done / phases.length * 100) : 0;
  const description = "Work through project milestones and objectives taken from your instructor's syllabus.";
  if (!phases.length) {
    return `${pageHeading("APPLY YOUR LEARNING", "Capstone Project", description)}<div class="empty-state"><strong>${state.course.syllabusSource ? "No project milestones published yet" : "The syllabus is required first"}</strong>${state.course.syllabusSource ? "The uploaded syllabus does not include learning objectives or schedule milestones yet." : "Ask your instructor to publish the syllabus before beginning course-specific project work."}</div>`;
  }
  return `${pageHeading("APPLY YOUR LEARNING", "Capstone Project", description, `<span class="tag blue">${done} / ${phases.length} phases</span>`)}
    <div class="two-column"><section class="phase-list">${phases.map((phase, index) => {
      const isDone = state.progress.completedPhases.includes(phase.id);
      return `<article class="card phase-card${isDone ? " done" : ""}"><span class="phase-number">${isDone ? "✓" : String(index + 1).padStart(2, "0")}</span><div><h3>${escapeHtml(phase.title)}</h3><p>${escapeHtml(phase.desc)}</p><label class="select-label" for="reflection-${index}" style="margin-top:9px">Working notes · ${escapeHtml(phase.deliverable)}</label><textarea class="reflection-input" id="reflection-${index}" data-phase="${escapeHtml(phase.id)}" maxlength="1600" placeholder="Capture your thinking here. These notes stay in this browser.">${escapeHtml(state.progress.reflections[phase.id] ?? "")}</textarea></div><div class="phase-actions"><button class="button${isDone ? "" : " button-primary"}" type="button" data-action="phase-toggle" data-phase="${escapeHtml(phase.id)}">${isDone ? "Completed" : "Complete phase"}</button></div></article>`;
    }).join("")}</section><aside><div class="card phase-progress"><div class="card-title-row"><div><h2>Your project path</h2><p>Focus on evidence and reflection.</p></div></div><div class="progress-track"><div class="progress-fill" style="width:${phaseProgress}%"></div></div><div class="course-progress" style="margin-top:8px"><span>${done} phases completed</span><strong>${phaseProgress}%</strong></div><div class="grade-note" style="margin-top:15px">Do not include personal, confidential, or restricted information in project notes.</div></div></aside></div>`;
}

function renderProgress() {
  const modules = courseModules();
  const phases = capstonePhases();
  const phaseCount = phases.length;
  const completedPhases = phases.filter(phase => state.progress.completedPhases.includes(phase.id)).length;
  const percent = coursePercent();
  const rows = modules.map((module, index) => `<tr><td>${String(index + 1).padStart(2, "0")}</td><td>${escapeHtml(module.title)}</td><td>${escapeHtml(module.source)}</td><td>${state.progress.completedModules.includes(module.id) ? `<span class="tag green">Complete</span>` : `<span class="tag">In progress</span>`}</td></tr>`).join("");
  const syllabusStatus = state.course.syllabusSource ? `Syllabus published: ${state.course.syllabusSource}.` : "Waiting for your instructor to publish the syllabus.";
  const phaseSummary = phaseCount ? `${completedPhases} of ${phaseCount} syllabus phases complete` : "No syllabus phases published yet";
  return `${pageHeading("YOUR LEARNING JOURNEY", "Progress", "A private snapshot of your activity on this device. These indicators are for learning—not grading.", `<button class="button button-danger" type="button" data-action="reset-progress">Reset my progress</button>`)}
    <section class="progress-summary"><div class="card progress-overview"><div class="ring" style="--percent:${percent}%"><strong>${percent}%</strong></div><div><h3>Course progress</h3><p>${state.progress.completedModules.filter(id => modules.some(module => module.id === id)).length} of ${modules.length} modules complete · ${phaseSummary}.</p></div></div><div class="card progress-stat"><small>PRACTICE POINTS</small><strong>${state.progress.quizPoints}</strong></div><div class="card progress-stat"><small>ASSESSMENTS TRIED</small><strong>${state.progress.assessments}</strong></div><div class="card progress-stat"><small>LEARNING STREAK</small><strong>${state.progress.streak}d</strong></div></section>
    <section class="card card-pad"><div class="card-title-row"><div><h2>Module progress</h2><p>Review a source or revisit a completed module whenever you need.</p></div></div><div class="table-wrap"><table class="progress-table"><thead><tr><th>#</th><th>MODULE</th><th>COURSE SOURCE</th><th>STATUS</th></tr></thead><tbody>${rows || `<tr><td colspan="4">No published modules yet.</td></tr>`}</tbody></table></div></section>
    <div class="grade-note" style="margin-top:14px">${escapeHtml(syllabusStatus)} Progress is stored in this browser profile only. Your instructor does not receive these records. It may be lost if you clear browser storage or use another device.</div>`;
}

function render() {
  if (!state.course) return;
  updateShell();
  const root = document.querySelector("#view-root");
  const renderers = {
    dashboard: renderDashboard,
    syllabus: renderSyllabus,
    assessments: renderAssessment,
    modules: renderModules,
    coach: renderCoach,
    activities: renderActivities,
    capstone: renderCapstone,
    progress: renderProgress
  };
  root.innerHTML = renderers[state.view]();
  if (state.view === "coach") {
    const messages = document.querySelector("#chat-messages");
    messages.scrollTop = messages.scrollHeight;
  }
}

async function refreshPublishedCourse() {
  if (document.visibilityState === "hidden" || document.querySelector("#course-dialog").open) return;
  if (document.activeElement?.matches("input, textarea, select")) return;
  try {
    const response = await fetch(apiUrl("/api/course"), { cache: "no-store" });
    if (!response.ok) throw new Error("Course refresh failed.");
    const latest = await response.json();
    const currentVersion = state.course?.updatedAt || JSON.stringify(state.course);
    const latestVersion = latest.updatedAt || JSON.stringify(latest);
    state.syncWarningShown = false;
    if (latestVersion !== currentVersion) {
      state.course = latest;
      if (!courseModules().some(module => module.id === state.selectedModuleId)) state.selectedModuleId = null;
      render();
      showToast("Your instructor updated the course materials.");
    }
  } catch {
    if (!state.syncWarningShown) {
      state.syncWarningShown = true;
      showToast("Course updates could not be checked. Your current view remains available.");
    }
  }
}

function navigate(view, moduleId = null) {
  if (!viewNames[view]) return;
  state.view = view;
  if (view === "modules") state.selectedModuleId = courseModules().some(module => module.id === moduleId) ? moduleId : null;
  else if (moduleId) state.selectedModuleId = moduleId;
  if (view === "assessments") state.assessmentResult = null;
  const moduleIndex = courseModules().findIndex(module => module.id === state.selectedModuleId);
  const route = moduleRouteViews.has(view) && moduleIndex >= 0 ? `${view}/${moduleIndex + 1}` : view;
  history.replaceState(null, "", `#${route}`);
  document.querySelector("#sidebar").classList.remove("open");
  render();
  document.querySelector("#view-root").focus({ preventScroll: true });
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function applyRouteFromHash() {
  const [view, moduleReference] = window.location.hash.slice(1).split("/");
  if (!viewNames[view]) {
    state.view = "dashboard";
    state.selectedModuleId = null;
    return;
  }
  state.view = view;
  if (!moduleRouteViews.has(view)) return;
  if (!moduleReference) {
    if (view === "modules") state.selectedModuleId = null;
    return;
  }
  const module = /^\d+$/.test(moduleReference)
    ? courseModules()[Number(moduleReference) - 1]
    : courseModules().find(item => item.id === moduleReference);
  state.selectedModuleId = module?.id ?? null;
}

window.addEventListener("hashchange", () => {
  if (!state.course) return;
  applyRouteFromHash();
  render();
});

function showToast(message) {
  const toast = document.querySelector("#toast");
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => toast.classList.remove("show"), 3600);
}

function openCourseDialog() {
  const form = document.querySelector("#course-form");
  form.elements.namedItem("title").value = state.course?.title ?? "";
  form.elements.namedItem("courseCode").value = state.course?.courseCode ?? "";
  form.elements.namedItem("instructor").value = state.course?.instructor ?? "";
  form.elements.namedItem("description").value = state.course?.description ?? "";
  form.elements.namedItem("courseSchedule").value = state.course?.courseSchedule ?? "";
  form.elements.namedItem("assessmentRequirements").value = state.course?.assessmentRequirements ?? "";
  form.elements.namedItem("gradingCriteria").value = state.course?.gradingCriteria ?? "";
  form.elements.namedItem("objectives").value = state.course?.objectives?.join("\n") ?? "";
  form.elements.namedItem("code").value = sessionStorage.getItem("tlt.instructorCode") ?? "";
  document.querySelector("#syllabus-file").value = "";
  document.querySelector("#course-files").value = "";
  updateUploadInstructions();
  document.querySelector("#course-dialog").showModal();
}

function updateUploadInstructions() {
  const syllabusFiles = [...document.querySelector("#syllabus-file").files];
  const materialFiles = [...document.querySelector("#course-files").files];
  const hasSyllabus = Boolean(state.course?.syllabusSource);
  const materialsInput = document.querySelector("#course-files");
  const syllabusButton = document.querySelector("#publish-syllabus");
  const materialsButton = document.querySelector("#publish-course");
  const materialsStep = document.querySelector("#materials-step");

  document.querySelector("#selected-syllabus").textContent = syllabusFiles.length
    ? `${syllabusFiles[0].name} selected · ${Math.ceil(syllabusFiles[0].size / 1024)} KB`
    : hasSyllabus ? `Published syllabus: ${state.course.syllabusSource}` : "No syllabus selected";
  document.querySelector("#selected-files").textContent = materialFiles.length
    ? `${materialFiles.length} file${materialFiles.length === 1 ? "" : "s"} selected · ${materialFiles.map(file => file.name).join(", ")}`
    : hasSyllabus ? "No course materials selected" : "Publish a syllabus first";

  document.querySelector("#syllabus-form-help").textContent = syllabusFiles.length
    ? "This file will be saved as the course syllabus and will not become a student module."
    : hasSyllabus ? "You can update syllabus details here or select a revised syllabus file." : "Required before course materials can be published.";
  syllabusButton.textContent = hasSyllabus ? "Update syllabus" : "Publish syllabus";
  syllabusButton.disabled = !hasSyllabus && !syllabusFiles.length;

  materialsInput.disabled = !hasSyllabus;
  materialsStep.classList.toggle("is-locked", !hasSyllabus);
  materialsStep.setAttribute("aria-disabled", String(!hasSyllabus));
  document.querySelector("#materials-form-help").textContent = !hasSyllabus
    ? "Publish the syllabus to unlock course materials."
    : materialFiles.length
      ? "Publishing these files replaces the current module list."
      : courseModules().length ? "Choose files to replace the current course modules." : "Choose course materials to create student modules.";
  materialsButton.textContent = courseModules().length ? "Replace course materials" : "Publish course materials";
  materialsButton.disabled = !hasSyllabus || !materialFiles.length;
}

function bytesToBase64(bytes) {
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
}

async function publishCourse(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const stage = event.submitter?.dataset.stage;
  if (!["syllabus", "materials"].includes(stage)) {
    showToast("Choose a syllabus or course-material publishing step.");
    return;
  }
  const files = [...document.querySelector(stage === "syllabus" ? "#syllabus-file" : "#course-files").files];
  if (stage === "syllabus" && !files.length && !state.course?.syllabusSource) {
    showToast("Upload the course syllabus before publishing course materials.");
    return;
  }
  if (stage === "materials" && !state.course?.syllabusSource) {
    showToast("Publish the course syllabus before uploading course materials.");
    return;
  }
  if (stage === "materials" && !files.length) {
    showToast("Choose at least one course-material file.");
    return;
  }
  const totalBytes = files.reduce((total, file) => total + file.size, 0);
  if ((stage === "syllabus" && files.length > 1)
    || files.some(file => file.size > 8 * 1024 * 1024)
    || (stage === "materials" && (files.length > 20 || totalBytes > 30 * 1024 * 1024))) {
    showToast(stage === "syllabus"
      ? "Choose one syllabus file under 8 MB."
      : "Choose up to 20 files, each under 8 MB, with 30 MB total.");
    return;
  }
  const button = document.querySelector(stage === "syllabus" ? "#publish-syllabus" : "#publish-course");
  document.querySelector("#publish-syllabus").disabled = true;
  document.querySelector("#publish-course").disabled = true;
  button.textContent = stage === "syllabus" ? "Extracting syllabus…" : "Extracting materials…";
  try {
    const encodedFiles = await Promise.all(files.map(async file => ({
      name: file.name,
      contentBase64: bytesToBase64(new Uint8Array(await file.arrayBuffer()))
    })));
    const values = Object.fromEntries(new FormData(form).entries());
    const response = await fetch(apiUrl("/api/course"), {
      method: "POST",
      headers: { "content-type": "application/json", "x-instructor-code": values.code },
      body: JSON.stringify({ ...values, stage, files: encodedFiles })
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Could not publish course.");
    state.course = result.course;
    state.progress = loadProgress();
    sessionStorage.setItem("tlt.instructorCode", values.code);
    if (stage === "syllabus") {
      document.querySelector("#syllabus-file").value = "";
      render();
      showToast("Syllabus published. Course materials are now unlocked.");
    } else {
      state.selectedModuleId = null;
      document.querySelector("#course-files").value = "";
      document.querySelector("#course-dialog").close();
      navigate("dashboard");
      showToast(`Course materials published. ${result.moduleCount} section${result.moduleCount === 1 ? "" : "s"} are ready for students.`);
    }
  } catch (error) {
    showToast(error.message || "Course publishing failed. Try again.");
  } finally {
    updateUploadInstructions();
  }
}

function recordAssessment(points) {
  state.progress.assessments += 1;
  state.progress.quizPoints += points;
  recordLearningActivity();
}

function submitQuiz() {
  const module = selectedModule();
  if (!module || state.assessmentSelection === null) {
    showToast("Select an option before checking your response.");
    return;
  }
  const quiz = buildQuiz(module);
  const choice = quiz.options[state.assessmentSelection];
  const correct = choice === quiz.answer;
  state.assessmentResult = correct
    ? { text: `Good source check. This statement is supported in “${module.title}.” Try explaining in your own words why it matters.`, warning: false }
    : { text: `This option is not supported by the selected passage. Revisit “${module.title}” and look for the idea that directly matches the course source.`, warning: true };
  state.assessmentSelection = null;
  recordAssessment(correct ? 1 : 0);
  render();
}

function submitWritten() {
  const answer = document.querySelector("#assessment-answer")?.value.trim() ?? "";
  if (answer.length < 12) {
    showToast("Add a little more of your reasoning before you reflect on it.");
    return;
  }
  state.assessmentAnswer = answer;
  state.assessmentResult = { text: "Response saved for this practice session. Before you move on, underline one claim you made and check which course passage supports it. This is a reflection prompt, not an automated grade.", warning: false };
  recordAssessment(1);
  render();
}

function startSpeechRecognition(targetId) {
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Recognition) {
    showToast("Speech recognition is not available in this browser or network context. You can type your response or use a secure HTTPS link.");
    return;
  }
  const recognition = new Recognition();
  recognition.lang = navigator.language || "en-US";
  recognition.interimResults = false;
  recognition.maxAlternatives = 1;
  recognition.onresult = event => {
    const target = document.querySelector(`#${targetId}`);
    if (target) {
      target.value = `${target.value}${target.value ? " " : ""}${event.results[0][0].transcript}`;
      target.dispatchEvent(new Event("input", { bubbles: true }));
    }
  };
  recognition.onerror = event => showToast(`Speech recognition: ${event.error}. You can type your response instead.`);
  try {
    recognition.start();
    showToast("Listening… speak clearly, then pause.");
  } catch {
    showToast("Microphone could not start. Check browser permissions, or type your response.");
  }
}

function speak(text) {
  if (!("speechSynthesis" in window)) {
    showToast("Text-to-speech is not available in this browser.");
    return;
  }
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.rate = 0.96;
  window.speechSynthesis.speak(utterance);
}

async function sendCoachMessage(event) {
  event.preventDefault();
  const input = document.querySelector("#coach-input");
  const question = input.value.trim();
  if (!question) return;
  const moduleId = document.querySelector("#coach-module")?.value || selectedModule()?.id;
  if (!moduleId) {
    showToast("Your instructor needs to publish course materials first.");
    return;
  }
  state.chat.push({ role: "user", content: question });
  input.value = "";
  const messages = document.querySelector("#chat-messages");
  messages.insertAdjacentHTML("beforeend", `<div class="chat-message coach-typing" id="coach-typing" aria-label="Coach is thinking"><i></i><i></i><i></i></div>`);
  messages.scrollTop = messages.scrollHeight;
  document.querySelector("#coach-send").disabled = true;
  try {
    const response = await fetch(apiUrl("/api/coach"), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ question, moduleId })
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "The coach could not respond.");
    state.chat.push({ role: "assistant", content: result.reply, sources: result.sources, mode: result.mode });
  } catch (error) {
    state.chat.push({ role: "assistant", content: `I couldn’t complete that request: ${error.message}. Your question is still here—check the course selection or try again.`, sources: [] });
  } finally {
    render();
    document.querySelector("#coach-input")?.focus();
    const send = document.querySelector("#coach-send");
    if (send) send.disabled = false;
  }
}

function toggleModuleComplete(moduleId) {
  if (state.progress.completedModules.includes(moduleId)) {
    state.progress.completedModules = state.progress.completedModules.filter(id => id !== moduleId);
  } else {
    state.progress.completedModules.push(moduleId);
    recordLearningActivity();
  }
  saveProgress();
  render();
}

function handleAction(button) {
  const action = button.dataset.action;
  if (action === "manage-course") openCourseDialog();
  if (action === "open-coach") navigate("coach");
  if (action === "open-module") {
    navigate("modules", button.dataset.id);
  }
  if (action === "back-modules") {
    navigate("modules");
  }
  if (action === "toggle-module-complete") toggleModuleComplete(button.dataset.id);
  if (action === "module-coach" || action === "activity-coach") {
    state.selectedModuleId = button.dataset.id || button.dataset.module;
    state.chat = [];
    navigate("coach");
  }
  if (action === "assessment-type") {
    state.assessmentType = button.dataset.type;
    if (state.assessmentType === "multiple-choice") state.assessmentMode = "written";
    state.assessmentAnswer = "";
    state.assessmentSelection = null;
    state.assessmentResult = null;
    render();
  }
  if (action === "assessment-mode") {
    state.assessmentMode = button.dataset.mode;
    render();
  }
  if (action === "choose-answer") {
    state.assessmentSelection = Number(button.dataset.index);
    render();
  }
  if (action === "submit-quiz") submitQuiz();
  if (action === "submit-written") submitWritten();
  if (action === "new-assessment") {
    state.assessmentSelection = null;
    state.assessmentResult = null;
    state.assessmentAnswer = "";
    render();
  }
  if (action === "assessment-speak") startSpeechRecognition("assessment-answer");
  if (action === "coach-voice") startSpeechRecognition("coach-input");
  if (action === "activity-hint") {
    const id = button.dataset.id;
    state.activityHints[id] = Math.min(3, (state.activityHints[id] ?? 0) + 1);
    render();
  }
  if (action === "complete-activity") {
    if (!state.progress.completedActivities.includes(button.dataset.id)) {
      state.progress.completedActivities.push(button.dataset.id);
      saveProgress();
    }
    recordLearningActivity();
    showToast("Reflection marked as complete. Nice work.");
  }
  if (action === "phase-toggle") {
    const phaseId = button.dataset.phase;
    const textarea = [...document.querySelectorAll("[data-phase]")].find(element => element.dataset.phase === phaseId);
    state.progress.reflections[phaseId] = textarea?.value.trim() ?? "";
    if (state.progress.completedPhases.includes(phaseId)) {
      state.progress.completedPhases = state.progress.completedPhases.filter(item => item !== phaseId);
    } else {
      state.progress.completedPhases.push(phaseId);
      recordLearningActivity();
    }
    saveProgress();
    render();
  }
  if (action === "read-message") {
    const message = state.chat[Number(button.dataset.index)];
    if (message) speak(message.content);
  }
  if (action === "clear-chat") {
    state.chat = [];
    render();
  }
  if (action === "reset-progress") {
    if (window.confirm("Reset this browser profile’s course progress? This cannot be undone.")) {
      localStorage.removeItem(progressKey(studentName()));
      state.progress = defaultProgress();
      state.activityHints = {};
      render();
      showToast("Your local progress was reset.");
    }
  }
}

async function initialize() {
  const nameInput = document.querySelector("#student-name");
  nameInput.value = localStorage.getItem("tlt.studentName") || "Learner";
  state.progress = loadProgress();
  try {
    const [configResponse, courseResponse] = await Promise.all([
      fetch(apiUrl("/api/config")),
      fetch(apiUrl("/api/course"))
    ]);
    if (!configResponse.ok || !courseResponse.ok) throw new Error("The REACH classroom service did not respond.");
    state.config = await configResponse.json();
    state.course = await courseResponse.json();
    state.progress = loadProgress();
    applyRouteFromHash();
    render();
    window.setInterval(refreshPublishedCourse, 15_000);
  } catch (error) {
    document.querySelector("#view-root").innerHTML = `<div class="empty-state"><strong>REACH could not load course services</strong>${escapeHtml(error.message)}<br><br>Refresh this page or ask your instructor to check that the classroom server is running.</div>`;
    showToast("Could not connect to the course service.");
  }

}

document.addEventListener("click", event => {
  const nav = event.target.closest("[data-view]");
  if (nav) {
    event.preventDefault();
    navigate(nav.dataset.view);
    return;
  }
  const action = event.target.closest("[data-action]");
  if (action) handleAction(action);
});
document.querySelector("#course-form").addEventListener("submit", publishCourse);
document.querySelector("#coach-form")?.addEventListener("submit", sendCoachMessage);
document.addEventListener("submit", event => {
  if (event.target.id === "coach-form") sendCoachMessage(event);
});
document.addEventListener("input", event => {
  if (event.target.id === "assessment-answer") state.assessmentAnswer = event.target.value;
  if (event.target.id === "student-name") {
    document.querySelector("#student-avatar").textContent = event.target.value.trim().slice(0, 1).toUpperCase() || "L";
  }
  if (event.target.matches("[data-phase]")) {
    state.progress.reflections[event.target.dataset.phase] = event.target.value;
    saveProgress();
  }
});
document.addEventListener("change", event => {
  if (event.target.id === "student-name") {
    localStorage.setItem("tlt.studentName", event.target.value.slice(0, 40));
    state.progress = loadProgress();
    if (state.course) render();
  }
  if (event.target.id === "syllabus-file" || event.target.id === "course-files") {
    updateUploadInstructions();
  }
  if (event.target.id === "assessment-module") {
    state.selectedModuleId = event.target.value;
    state.assessmentSelection = null;
    state.assessmentResult = null;
    render();
  }
  if (event.target.id === "coach-module") {
    state.selectedModuleId = event.target.value;
    render();
  }
});
document.querySelector("#mobile-menu").addEventListener("click", () => document.querySelector("#sidebar").classList.toggle("open"));
document.querySelector("#manage-course").addEventListener("click", openCourseDialog);
initialize();
