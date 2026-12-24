# Investigation records

These are redacted exports of real application requests from two workspaces. They are never imported into the live dashboard. All times are UTC.

| File | What to check |
| --- | --- |
| [Error logs](error-logs.jsonl) | Four unique request logs. Each line is a separate JSON object. |
| [Run history](history.json) | Four runs in timestamp order. Follow the file field to the report. |
| [Access denied](access-denied.json) | Automatic case for a denied identity check. Match log 30508 to trace 30509. The judge challenged the proposed cause. |
| [Provider rejection](provider-rejected.json) | Groq returned HTTP 400 while processing logs. DDopS retained the evidence. Missing tokens and cost remain null. |
| [Log review](log-review.json) | The agent read 35 records. Successful and denied requests both appeared. The judge found insufficient proof of the proposed cause. |
| [Jury login](jury-login.json) | We deliberately submitted a wrong password as an access-control test. Log 288 and trace 289 represent a single denial. The judge flagged a possible false alarm. |

## Reading the report

* **Identity** — `id`, `started`, `kind`, `agent` and `model` identify the run. The history index stores the observation count. The full report contains an array of selected records.
* **Evidence** — `observations[].ref` is a citation key. Match `trace_id` and `span_id` to correlate records. Metric totals are cumulative within a run. The same event can appear in multiple investigations.
* **Jury login** — Match each entry in `evidence_selection.selected_model_refs` and the graph’s `ref` to `observations[].ref` in this report. Ten of the eleven observations were selected for the model. The source and packet sizes count characters, not tokens.
* **Findings** — `diagnosis.output` records the model's proposal, alternative, evidence gap, suggested check and references. Treat those statements as hypotheses. Compare them with `judge.output` and `assessment` before relying on them.
* **Confidence** — the recorded vote is categorical. There is no calibrated probability. An insufficient vote withholds the recommendation. A possible false alarm needs independent confirmation.
* **Execution** — `timeline` contains actual node events. `graph.calls` identifies the graph reads. Each model stage has an outcome and usage if reported. The specialist field is included when a separate local specialist call was recorded.
* **Review** — `state` and `review_required` describe the review queue at export. A pending review is not approval. No remediation ran. Credentials, headers, personal identifiers, uploads and raw prompt bodies are excluded.
