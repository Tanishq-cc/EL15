# Explain Like I'm Five (But Angry)

An interactive learning app that teaches a topic through one of four dramatic
teacher personas. Students can ask follow-up questions, listen to Fish Audio
voice responses, explain concepts back for evaluation, and review their
learning progress.

## Features

- Four selectable teachers: Angry Professor, Disappointed Parent, Bollywood
  Villain, and Overexcited Teacher.
- Lessons for free-form topics and questions, context-aware classroom
  conversations, teach-back grading, and targeted reteaching powered by Gemini.
- Optional curriculum prompts from `public/sample-questions.csv`; it is a
  question bank, not a topic allowlist or factual answer database. Topics that
  are absent from it still receive fresh Gemini lessons.
- Eight teacher quick actions, suggested follow-up questions, uncertainty and
  ambiguity notes, and optional validated graphs or concept diagrams.
- Learner-scoped conversation history, saved questions/answers, revision-card
  conversion, and controls to clear a conversation or all classroom history.
- Lesson visuals that generate a validated, clearly illustrative chart only
  when it helps explain the topic.
- Lesson-specific Challenge Mode with mixed question types, difficulty levels,
  answer explanations, computed scoring, and retry questions.
- Revision cards generated from lesson concepts, prioritized for missed ideas,
  with topic filters and spaced review.
- Fish Audio-only text-to-speech for lessons and all four teachers, with
  slightly faster playback and visible retry errors.
- Browser speech recognition for spoken questions where the browser supports it
  and microphone access is granted.
- Optional MongoDB-backed learning history, concept progress, XP, achievements,
  streaks, and request rate limiting.
- First-visit onboarding and a clearly labelled guided demo. The demo uses the
  real lesson and grading APIs; demo teach-back results are not saved to learning
  history or XP, and demo revision progress is not saved.
- Responsive dark comic-book interface with reduced-motion-aware animations.

## Technology

- Next.js App Router, React, and TypeScript
- Tailwind CSS, Framer Motion, and Lucide React
- Google Gemini via `@google/genai`
- Fish Audio for server-side speech synthesis
- MongoDB for persistent learning data and production rate limiting
- Zod and Vitest

## Requirements

- Node.js 20.9 or later (Node.js 22 LTS is recommended)
- npm
- Gemini API credentials for AI lessons, follow-up answers, grading, and
  reteaching
- Fish Audio credentials and four voice reference IDs for Fish Audio speech
- MongoDB for persistent learning history and production AI/voice rate limiting

The app and its pages can be built without provider credentials. AI and voice
features return configuration errors until their corresponding server-side
environment variables are set.

## Local setup

```bash
npm ci
cp .env.example .env.local
```

Edit `.env.local` and add the credentials described below. Keep this file
private; it is ignored by Git. Then start the app:

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Environment variables

All provider credentials are read on the server. **Do not prefix any of these
variables with `NEXT_PUBLIC_`.**

| Variable | Required for | Notes |
| --- | --- | --- |
| `GEMINI_API_KEY` | AI lesson, follow-up, grading, and reteaching | Create a key in Google AI Studio. Required for AI responses. |
| `GEMINI_MODEL` | Optional Gemini model override | Defaults to low-latency `gemini-3.5-flash-lite` in the app. |
| `LESSON_CONTEXT_SECRET` | Signed lesson context and learning-profile keying | Recommended: set a separate, long random secret. If omitted, the app derives it from `GEMINI_API_KEY`. |
| `MONGODB_URI` | Production rate limiting and persistent learning history | Use a MongoDB connection string and allow the deployed app to connect to the cluster. Production AI and voice requests require this shared rate-limit store. |
| `MONGODB_DB` | Optional MongoDB database name | Defaults to `eli5_angry`. |
| `FISH_API_KEY` | Fish Audio speech | Fish requests are made only from the server. |
| `FISH_MODEL` | Optional Fish Audio model override | Defaults to `s3-pro-free`. `s3-pro-free` is free under fair-use limits; its `latency: "low"` setting runs at balanced latency. Set `s3-pro` for Fish's actual low-latency mode; it is billed by text usage. |
| `FISH_VOICE_ANGRY_PROFESSOR` | Angry Professor voice | Fish Audio reference ID. |
| `FISH_VOICE_DISAPPOINTED_PARENT` | Disappointed Parent voice | Fish Audio reference ID. |
| `FISH_VOICE_BOLLYWOOD_VILLAIN` | Bollywood Villain voice | Fish Audio reference ID. |
| `FISH_VOICE_OVEREXCITED_TEACHER` | Overexcited Teacher voice | Fish Audio reference ID. |

Set all four Fish reference IDs if all four teacher voices should be available.
Teacher playback uses Fish Audio only; if synthesis or playback fails, the app
shows an error and offers a retry instead of switching to browser speech.
Microphone recognition is a separate browser capability and requires the
user's permission.

Lesson narration and teacher answers use Fish Audio, with audio played at 1.2×
speed while preserving pitch. Fish Audio audio is streamed through the server;
Stop cancels active synthesis. Long requests may run up to four minutes, and
timeouts or interrupted streams are reported instead of being treated as
complete audio. Fish Audio documents `latency: "low"` as the earliest-first-
audio mode for `s3-pro`; the free `s3-pro-free` model accepts the option but
runs at balanced latency. The default stays on the free model to avoid
enabling billable usage without an explicit configuration.

`.env.example` contains variable names and safe defaults only. Replace the blank
values in `.env.local` with credentials from the providers; do not put real
credentials in `.env.example`, source code, or client-side variables.

## Learner profiles and saved data

Before a non-demo lesson, the app asks for a display name (up to 60 characters).
On the same browser, entering the same name resumes that browser's named learner
profile; different names use separate profiles. This is a convenience, not
authentication: profiles are not shared across browsers or devices, and two
people using the same display name in one browser share that profile. Existing
anonymous progress is left unchanged when a named profile is first created.

MongoDB's `learning_profiles` collection stores the display name, concept
progress, revision cards and their spaced-review schedule, and aggregate XP and
achievement data. The `classroom_conversations` collection stores signed lesson
context and saved classroom turns under a hash of the learner key. The separate
`learning_attempts` collection stores one document per completed lesson or
focused retry, including topic, teacher, score out of 10, and XP earned. It does
not store teach-back free-text answers or microphone audio. Classroom questions
and teacher answers are stored only to support saved conversations; deleting a
conversation, all classroom history, or the active learner profile removes
those stored turns.
Demo attempts are not saved. Legacy embedded attempts are moved to
`learning_attempts` when the profile is next loaded; their historical XP is
reported as 0 because it was not stored per attempt before this change. The
`ai_rate_limits` collection stores hashed request identifiers and short-lived
timestamps for rate limiting. Learners can delete the active profile, its
attempt records, and revision cards from the progress dashboard.

## Demo

On the landing page, choose **TRY DEMO** to start with a sample Binary Search
topic, the Angry Professor, and anger level 2. Continue to the lesson when
ready. Demo Mode is labelled in the lesson flow. It still calls the configured
Gemini and Fish Audio services; it does not fabricate explanations or grades.
Teach-back results from demo sessions are not added to saved learning history
or XP. Use **DEMO ACTIVE · RESET** to leave demo mode.

The first-visit onboarding explains the three main steps. It can be skipped and
reopened later with **HOW IT WORKS**.

## Tests and production build

```bash
npm test
npm run lint
npm run build
npm run start
```

`npm run start` serves the production build locally. API integrations still
require valid environment variables and network access to Gemini, Fish Audio,
and MongoDB.

## Deploy to Vercel

Deployment is not performed by this repository's build or setup commands. To
deploy, connect the project to a Vercel project and review its settings before
publishing:

1. Import the repository in Vercel and keep the Next.js framework preset.
2. Set the production environment variables from the table above in the Vercel
   project settings. Add them separately for Preview if preview deployments
   should use live services.
3. Configure MongoDB network access for the deployed application and use a
   database user with only the permissions it needs.
4. Confirm the deployment plan permits the route durations configured in the
   API handlers. AI routes allow up to 60 seconds; the Fish Audio route allows
   up to 300 seconds for audio split into chunks. The platform may terminate a
   request that exceeds the configured or plan limit.
5. Run a preview deployment and test AI, all four configured Fish voices,
   Fish Audio playback and retry behavior, learning-history persistence, and
   the full demo journey before promoting it to production.

The app uses the Next.js Node.js runtime for server-side API handlers. Provider
keys and voice reference IDs must remain server-side and must never be exposed
in browser bundles or logs. Do not deploy or publish without the project
owner's approval.
