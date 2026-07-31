# O-Resolve

This folder contains the O-Resolve frontend for the TAM Buddy troubleshooting triage and weekly reporting MVP.

It uses:

- Oracle JET 20.1.0
- Knockout observables and computed values
- RequireJS AMD modules
- Redwood theme CSS
- `oj-tab-bar` for workspace navigation
- `oj-module` with separate MVVM view/viewModel files

The duplicated triage/reporting logic lives in:

```text
js/services/triageService.js
```

The active entry points are:

```text
index.html
js/main.js
js/appController.js
js/views/*.html
js/viewModels/*.js
```

Run from the repository root:

```bash
npm run serve
```

Open:

```text
http://localhost:8020
```

## MVP Criteria Coverage

| Criteria | Where it is covered |
| --- | --- |
| Free-text issue intake | New Troubleshooting Issue screen, Free-text Issue Description |
| Structured issue intake | Troubleshooting area, customer, environment, source/caller, affected system, failing operation, impact, start time, recent changes, evidence fields |
| Missing-info detection | Triage Plan and Clarifying Questions outputs |
| Clarifying questions | Generate Clarifying Questions button |
| Troubleshooting checklist | Generate Triage Plan button |
| Evidence summarization | Evidence Analyzer screen |
| Escalation-ready summary | Generate Escalation Summary button |
| Weekly report generation | Weekly Report Builder screen and Generate Weekly Report Update button |
| Customer update draft | Generate Customer Update button |
| Copyable output | Copy buttons on triage, evidence, and weekly outputs |
| Export to PDF/DOCX | Format dropdown plus Save As buttons on triage, evidence, and weekly outputs |
| Outlook web email drafts | Outlook buttons launch generated triage, evidence, weekly, and saved draft outputs in `outlook.office.com` compose drafts |
| Save issue history | Save Draft stores recent drafts in browser local storage with date/time labels |
| Case and draft deletion | Delete buttons remove selected cases or saved drafts and update visible counters automatically |
| Draft management | Drafts tab lets users select, copy, redact, save as PDF/DOCX, open as Outlook drafts, reopen drafts for editing, and delete drafts |
| Severity classification | Suggested severity badge on the intake screen |
| Redaction helper | Redact buttons use local rules plus known form values to mask emails, URLs, IPs, IDs, tokens, customer, source, and affected resource text |
| Guardrails | Outputs separate confirmed facts from assumptions and avoid root-cause certainty |

## Outlook Web Email

O-Resolve opens mail drafts in Outlook on the web only. It does not need Microsoft setup; every email button opens a browser link to `outlook.office.com`.

1. Start the app with `npm run serve:ojet-mvvm`.
2. Enter a recipient in the `To` field on a generated output.
3. Click `Outlook`.
4. Review and send the email from the `outlook.office.com` browser tab.
