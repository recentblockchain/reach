# REACH – Responsible Education through Adaptive and Collaborative Human-AI Learning

REACH is a classroom learning app for a trusted local network or a hosted service. An instructor publishes course materials from a browser; students use the shared course workspace for modules, source-linked study prompts, low-stakes practice, activities, and syllabus-aligned project milestones. It starts with an empty course space so the workspace reflects the instructor's uploaded materials.

## Run on Windows

1. Install Node.js 22.13 or newer, but earlier than 27.
2. Open PowerShell in this folder and install the app dependencies:

   ```powershell
   npm.cmd install
   ```

3. Start the classroom server:

   ```powershell
   npm.cmd start
   ```

4. Keep that terminal open. It prints an instructor upload code and one or more student links. Open `http://localhost:4173/reach.html` on the teaching computer; share a `http://<computer-LAN-address>:4173/reach.html` link with students on the same trusted Wi-Fi/LAN. Numbered links such as `/reach.html#modules/1` and `/reach.html#coach/8` open the matching module or coach view in the current published course.
5. In **Instructor · manage course**, enter the upload code and select materials, then choose **Extract and publish**. Course title and code can be inferred from a labelled syllabus or filename; instructor-entered values take precedence. Syllabus description, objectives, schedule, assessment requirements, and grading criteria are populated from labelled sections when present, and can be edited in the instructor workspace. Published schedule milestones drive the student project workspace. Publishing new files replaces the current course materials; syllabus fields can also be updated without re-uploading files. Students can refresh the same link to see changes.

If the port is in use, set a different port before starting, for example `$env:PORT = "4174"; npm.cmd start`. You can set a stable instructor code before launch with `$env:TLT_INSTRUCTOR_CODE = "your-long-random-code"`. The server generates and prints a temporary code otherwise. Do not share that code with students.

## Course file support

Upload up to 20 files, 8 MB each and 30 MB total. Text is extracted locally on the classroom computer from PDF, DOCX, PPTX, XLSX, ODT, ODP, ODS, EPUB, RTF, HTML, Markdown, CSV, and TXT. Password-protected or scanned/image-only files need to be unlocked or OCR-processed before upload. The app does not execute uploaded code.

Published text is stored in `data/course.json` for local runs or `$DATA_DIR/course.json` on a hosted service. Keep the course file private and back it up if you need to preserve a course. Students' names, progress, reflections, and practice activity are stored in that student's browser only; they are not sent to the server or instructor. GitHub Pages alone cannot receive or share live instructor uploads. It can remain the student-facing URL when its static front end is configured to call the Render backend described below. REACH is a pilot classroom app, not an LMS, gradebook, or account system.

## Deploy to Render

The root `render.yaml` defines a Node web service, a persistent disk at `/var/data`, and a generated instructor upload code. To deploy:

1. Push the REACH app source to a GitHub repository.
2. In Render, create a **Blueprint** from that repository and review the service and disk plan before applying it. Render persistent disks require a paid service plan; check the current price in your account.
3. After the first deploy, open the service's **Environment** settings to retrieve `TLT_INSTRUCTOR_CODE`. The production server deliberately does not print this secret in its logs. Share the code only with the instructor.
4. Verify the service is healthy at `/health`, then use `https://reach-classroom.onrender.com/reach.html` for the first live test. Numbered links such as `/reach.html#modules/1` open the current first module.
5. To preserve the existing GitHub Pages student URL, publish the app front-end files from `public` to the `gh-pages` branch and set that branch's `reach-config.js` to the Render service origin. The Render Blueprint already allows the `https://recentblockchain.github.io` origin. Do this only after the backend is healthy; until then, use the Render URL.

Uploaded course content is stored on the persistent disk and survives service restarts and deploys. The app is publicly accessible to anyone with the service URL; the instructor code protects course replacement, not reading published content. Use HTTPS and do not publish student records or restricted materials. See Render's [Blueprint](https://render.com/docs/blueprint-spec), [disk](https://render.com/docs/disks), and [Node version](https://render.com/docs/node-version) documentation for current platform details.

## AI and voice options

By default, the coach runs in local guided mode: it retrieves relevant course passages and provides study prompts without contacting an AI provider. To enable live responses from an OpenAI-compatible provider, configure the endpoint on the teaching computer or as Render environment variables:

```powershell
$env:TLT_AI_BASE_URL = "https://your-approved-provider.example/v1"
$env:TLT_AI_MODEL = "your-model-name"
$env:TLT_AI_API_KEY = "your-secret"
npm.cmd start
```

Keep the API key out of source files and browser settings. When configured, the provider receives the learner's question and selected course excerpts. Use only a provider and course materials approved by your institution. Provider errors are shown to the learner; REACH does not switch providers or silently invent model responses.

Text-to-speech depends on the student's browser. Browser microphone speech recognition generally requires HTTPS or `localhost`; the default LAN link is HTTP, so voice input may be unavailable on student devices until the school provides a trusted HTTPS setup. Typed responses remain available.

## Safety and classroom use

- The local server listens on all network interfaces to make a classroom link possible; use it only on a trusted network. A Render deployment is publicly reachable over HTTPS, but REACH does not provide student accounts or access controls.
- Students can read the published course. The instructor code protects course replacement, but it is not a full identity or role-management system.
- Do not upload student records, identifiable health data, or restricted content. Review institutional AI/data policies before enabling an external model.
- The AI coach is a study aid, not an authority or grading tool. Review course content and any model-generated guidance before relying on it.

## Validate

```powershell
npm.cmd test
```
