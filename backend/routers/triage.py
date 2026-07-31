"""Ollama-assisted artifacts for the O-Resolve troubleshooting workspace.

Ollama runs locally and needs no API key. If it is unavailable, the frontend
continues to use its built-in deterministic templates.
"""

import json
import os
import re
from pathlib import Path
from time import perf_counter
from typing import Literal

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field
from dotenv import load_dotenv


router = APIRouter(prefix="/api/triage", tags=["triage"])
BACKEND_DIR = Path(__file__).resolve().parents[1]
# Local configuration is optional; no credentials are needed for Ollama.
load_dotenv(BACKEND_DIR / ".env.ollama")

Artifact = Literal[
    "triage",
    "clarifying_questions",
    "escalation_summary",
    "weekly_update",
    "customer_update",
    "evidence_summary",
    "weekly_summary",
]

WeeklyTemplate = Literal["tam_update", "executive_brief", "customer_success", "operations_handoff"]


class GenerateRequest(BaseModel):
    artifact: Artifact
    issue: dict[str, str] = Field(default_factory=dict)
    notes: str = Field(default="", max_length=30000)
    template: WeeklyTemplate | None = None


ARTIFACT_INSTRUCTIONS = {
    "triage": "Create a troubleshooting triage plan with issue summary, confirmed facts, assumptions, missing information, clarifying questions, likely causes, recommended troubleshooting steps, and evidence to collect.",
    "clarifying_questions": (
        "Return a concise Markdown clarification packet with exactly these sections, in this order: "
        "`## Clarifying Questions`, `## Missing Information`, and `## Evidence To Request`. "
        "Under `## Clarifying Questions`, write exactly four distinct numbered questions. Each question must end "
        "with a question mark and target an absent or unverified fact. If the intake is otherwise complete, ask "
        "about the comparison path, owner, timeline, or evidence quality instead of returning fewer questions. "
        "Under each of the other two headings, provide three concise bullet points. Do not add an introduction, "
        "diagnosis, answers, or any extra sections."
    ),
    "escalation_summary": "Create an escalation-ready handoff with customer, environment, impact, issue, timeline, evidence, confirmed facts, assumptions, current hypothesis, help requested, and next steps.",
    "weekly_update": "Create a manager-ready weekly update with customer work completed, key progress, open risks or blockers, next steps, and follow-up items.",
    "customer_update": "Create a concise, customer-safe status update. State what is confirmed, what is still being investigated, the next checks, and when the customer can expect the next update only if a time was supplied.",
    "evidence_summary": "Analyze the supplied diagnostic notes. Separate what the evidence confirms from what it does not confirm, then give likely interpretations, recommended next checks, and risks or gaps.",
    "weekly_summary": "Create a manager-ready weekly summary with customer work completed, key progress, open risks or blockers, next steps, and follow-up items.",
}

ARTIFACT_MAX_TOKENS = {
    "triage": 1100,
    # Gemini's visible answer and its internal reasoning share this allowance.
    # A smaller limit can cut a question off midway through the response.
    "clarifying_questions": 1200,
    "escalation_summary": 1050,
    "weekly_update": 950,
    "customer_update": 850,
    "evidence_summary": 950,
    "weekly_summary": 950,
}

WEEKLY_TEMPLATE_INSTRUCTIONS = {
    "tam_update": (
        "Use this exact section order: Customer Work Completed, Key Progress, Open Risks / Blockers, "
        "Next Steps, and Items Requiring Follow-Up."
    ),
    "executive_brief": (
        "Write an executive-ready brief with these sections: Overall Status, Business Impact, Key Progress, "
        "Decisions / Escalations Needed, Risks, and Next Week. Keep it concise and outcome-focused."
    ),
    "customer_success": (
        "Write a customer-success update with these sections: Customer Outcomes, Work Completed, Progress / Wins, "
        "Open Risks, and Planned Next Steps. Use constructive, account-focused wording."
    ),
    "operations_handoff": (
        "Write an operational handoff with these sections: Current Status, Confirmed Evidence, Open Blockers, "
        "Owners / Dependencies, and Immediate Next Actions. Make owners explicit only when supplied in the notes."
    ),
}


def ollama_enabled() -> bool:
    return os.getenv("ORESOLVE_OLLAMA_ENABLED", "true").lower() in {"1", "true", "yes", "on"}


def ollama_settings() -> tuple[str, str]:
    return (
        os.getenv("ORESOLVE_OLLAMA_BASE_URL", "http://127.0.0.1:11434/v1"),
        os.getenv("ORESOLVE_OLLAMA_MODEL", "llama3.2"),
    )


@router.get("/status")
def triage_status():
    """Configuration check safe for the browser; never exposes credentials."""
    base_url, model = ollama_settings()
    return {"ai_configured": ollama_enabled(), "provider": "ollama", "model": model, "base_url": base_url}


def numbered_question_count(markdown: str) -> int:
    """Count numbered questions in the clarifying-question section only."""
    section = markdown
    match = re.search(r"^##\s+Clarifying Questions\s*$([\s\S]*?)(?=^##\s+|\Z)", markdown, re.IGNORECASE | re.MULTILINE)
    if match:
        section = match.group(1)
    return len(re.findall(r"^\s*\d+[.)]\s+", section, re.MULTILINE))


@router.post("/generate")
def generate_artifact(request: GenerateRequest):
    if not ollama_enabled():
        raise HTTPException(
            status_code=503,
            detail="Ollama is disabled. The browser will use its local template fallback.",
        )

    try:
        from openai import OpenAI

        base_url, model = ollama_settings()
        client = OpenAI(
            # The OpenAI-compatible client requires a value, but Ollama does
            # not authenticate requests on its default local endpoint.
            api_key="ollama",
            base_url=base_url,
        )
        case_context = {
            "case_fields": request.issue,
            "additional_notes": request.notes,
        }
        task_instruction = ARTIFACT_INSTRUCTIONS[request.artifact]
        if request.artifact == "weekly_summary":
            task_instruction = f"{task_instruction}\n\nSelected weekly format: {WEEKLY_TEMPLATE_INSTRUCTIONS[request.template or 'tam_update']}"
        messages = [
                {
                    "role": "system",
                    "content": (
                        "You are O-Resolve, a Technical Account Manager troubleshooting copilot. "
                        "Use only the supplied case data. Never invent facts, timestamps, ticket IDs, owners, "
                        "configuration values, or root causes. Clearly distinguish confirmed facts from assumptions. "
                        "Recommend evidence collection before disruptive changes. Keep the TAM in control of customer "
                        "communication and escalation. Keep the response concise and action-oriented. "
                        "Return Markdown only; do not wrap it in a code fence."
                    ),
                },
                {
                    "role": "user",
                    "content": (
                        f"Requested artifact: {request.artifact}\n"
                        f"Task: {task_instruction}\n\n"
                        f"Case data:\n{json.dumps(case_context, ensure_ascii=False, default=str, indent=2)}"
                    ),
                },
            ]
        started_at = perf_counter()
        completion = client.chat.completions.create(
            model=model,
            messages=messages,
            temperature=0.2,
            max_tokens=ARTIFACT_MAX_TOKENS[request.artifact],
        )
        output = (completion.choices[0].message.content or "").strip()
        if not output:
            raise RuntimeError("The model returned an empty response")

        # A precise prompt normally produces four questions. Retry once when a
        # model ignores that requirement instead of returning an unhelpful
        # one-question result to the user.
        if request.artifact == "clarifying_questions" and numbered_question_count(output) < 4:
            retry_messages = messages + [
                {"role": "assistant", "content": output},
                {
                    "role": "user",
                    "content": (
                        "Rewrite the response now. It must include exactly four distinct numbered questions under "
                        "`## Clarifying Questions`, followed by `## Missing Information` and "
                        "`## Evidence To Request`. Do not omit any section."
                    ),
                },
            ]
            completion = client.chat.completions.create(
                model=model,
                messages=retry_messages,
                temperature=0.2,
                max_tokens=ARTIFACT_MAX_TOKENS[request.artifact],
            )
            output = (completion.choices[0].message.content or "").strip()
            if not output:
                raise RuntimeError("The model returned an empty response on retry")
            if numbered_question_count(output) < 4:
                raise RuntimeError("The model returned fewer than four complete clarifying questions")

        return {
            "output": output,
            "ai_used": True,
            "provider": "ollama",
            "model": model,
            "latency_ms": round((perf_counter() - started_at) * 1000),
        }
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"O-Resolve GenAI request failed: {exc}") from exc
