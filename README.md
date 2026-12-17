# REACH – Responsible Education through Adaptive and Collaborative Human-AI Learning

REACH is a classroom-network learning app. An instructor publishes course materials from a browser; students use the shared course workspace for modules, source-linked study prompts, low-stakes practice, activities, and a five-phase capstone. The sample course is demonstration content—replace it with instructor-approved materials before class.

## Run on Windows

1. Install Node.js 22.13 or newer.
2. Open PowerShell in this folder and install the app dependencies:

   ```powershell
   npm.cmd install
   ```

3. Start the classroom server:

   ```powershell
   npm.cmd start
   ```

4. Keep that terminal open. It prints an instructor upload code and one or more student links. Open `http://localhost:4173/` on the teaching computer; share a `http://<computer-LAN-address>:4173/` link with students on the same trusted Wi-Fi/LAN.
5. In **Instructor · manage course**, enter the upload code, course details, and selected materials, then choose **Extract and publish**. Publishing replaces the current course. Students can refresh the same link to see it.

If the port is in use, set a different port before starting, for example `$env:PORT = "4174"; npm.cmd start`. You can set a stable instructor code before launch with `$env:TLT_INSTRUCTOR_CODE = "your-long-random-code"`. The server generates and prints a temporary code otherwise. Do not share that code with students.

## Course file support

Upload up to 20 files, 8 MB each and 30 MB total. Text is extracted locally on the classroom computer from PDF, DOCX, PPTX, XLSX, ODT, ODP, ODS, EPUB, RTF, HTML, Markdown, CSV, and TXT. Password-protected or scanned/image-only files need to be unlocked or OCR-processed before upload. The app does not execute uploaded code.

Published text is stored in `data/course.json` on the teaching computer. Keep this folder private and back it up if you need to preserve a course. Students' names, progress, reflections, and practice activity are stored in that student's browser only; they are not sent to the server or instructor. This is a local classroom app, not an LMS, gradebook, account system, or production hosting setup.

## AI and voice options

By default, the coach runs in local guided mode: it retrieves relevant course passages and provides study prompts without contacting an AI provider. To enable live responses from an OpenAI-compatible provider, configure the endpoint on the teaching computer before starting REACH:

```powershell
$env:TLT_AI_BASE_URL = "https://your-approved-provider.example/v1"
$env:TLT_AI_MODEL = "your-model-name"
$env:TLT_AI_API_KEY = "your-secret"
npm.cmd start
```

Keep the API key out of source files and browser settings. When configured, the provider receives the learner's question and selected course excerpts. Use only a provider and course materials approved by your institution. Provider errors are shown to the learner; REACH does not switch providers or silently invent model responses.

Text-to-speech depends on the student's browser. Browser microphone speech recognition generally requires HTTPS or `localhost`; the default LAN link is HTTP, so voice input may be unavailable on student devices until the school provides a trusted HTTPS setup. Typed responses remain available.

## Safety and classroom use

- The server listens on all network interfaces to make a local classroom link possible. Use only on a trusted network; the default service does not provide TLS, student accounts, or network access controls.
- Students can read the published course. The instructor code protects course replacement, but it is not a full identity or role-management system.
- Do not upload student records, identifiable health data, or restricted content. Review institutional AI/data policies before enabling an external model.
- The AI coach is a study aid, not an authority or grading tool. Review course content and any model-generated guidance before relying on it.

## Validate

```powershell
npm.cmd test
```
