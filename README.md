# O-Resolve

O-Resolve is a local troubleshooting triage and reporting copilot for Technical Account Managers. It turns structured intake and diagnostic notes into triage plans, clarifying questions, evidence summaries, escalation handoffs, customer updates, and weekly reports.

It works in two modes:

- **Ollama mode:** a local Ollama model generates the artifacts. No API key, cloud account, or customer data upload is required.
- **Template fallback:** if the backend or Ollama is unavailable, the browser produces deterministic local templates so the app remains usable.

## Quick start

Requirements: Node.js 18+, Python 3.10+, and [Ollama](https://ollama.com/) (optional but recommended).

```bash
git clone https://github.com/whtangO/O-Resolve.git
cd O-Resolve
ollama pull llama3.2
python3 -m venv backend/.venv
backend/.venv/bin/pip install -r backend/requirements.txt
```

In one terminal, start the backend:

```bash
backend/.venv/bin/uvicorn --app-dir backend main:app --reload --port 8001
```

In a second terminal, start the frontend:

```bash
npm run serve
```

Then open http://localhost:8020. Confirm the local model first with `npm run ollama:check`.

On Windows, use `backend\\.venv\\Scripts\\python -m pip` and `backend\\.venv\\Scripts\\uvicorn` in place of the macOS/Linux virtual-environment paths.

## Configuration

The defaults target a local Ollama server at `http://127.0.0.1:11434/v1` using `llama3.2`. To choose another installed model, copy the example file and edit it:

```bash
cp backend/.env.ollama.example backend/.env.ollama
```

`backend/.env.ollama` is ignored by Git. It contains no secret by default, but it is kept local so personal settings never affect a colleague's setup.

## Project layout

```text
backend/             FastAPI bridge to local Ollama
ojet-mvvm/           Oracle JET browser application
scripts/             Local environment checks
```

Generated presentations, dependency folders, virtual environments, scratch files, archives, and private environment files are intentionally excluded.

## Useful commands

```bash
npm run check          # syntax-check frontend JavaScript
npm run ollama:check   # verify Ollama and the selected model
npm run serve          # serve frontend on http://localhost:8020
```

## Guardrails

Do not paste credentials or sensitive customer data into the tool. Treat model output as a draft: validate facts, separate evidence from assumptions, and collect diagnostics before making disruptive changes.
