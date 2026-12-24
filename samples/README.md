# Read a real investigation

These four reports came from two local workspaces. We removed sensitive details. All times are UTC.

**Saved reports stay separate from the live dashboard.**

## Count the requests

| 7 entries | → 6 records | → 4 requests |
| :---: | :---: | :---: |
| Count every HTTP 401 in the four reports. | Count log **30508** once. It appears twice. | Match each log to its trace using both IDs. |

Two pairs share the same trace and span IDs. Each pair describes one denied request.

| Website log | Matching trace record | Where to check |
| --- | --- | --- |
| 30508 | 30509 | [Access check](access-denied.json) |
| 288 | 289 | [Jury sign-in](jury-login.json) |
| 31031 and 31039 | No matching spans in this report | [Log review](log-review.json) |

[Open the four request logs](error-logs.jsonl) · [See the timeline](history.json) · [View the diagram](../docs/design.pdf)

## Follow one case

Open [Jury sign-in](jury-login.json). A tester entered a wrong password on purpose.

1. Find **288** and **289** in `observations`.
2. Compare `trace_id` and `span_id`. Both match.
3. Read `assessment`. The judge flagged a **possible false alarm**.

The system saw the denial. It could not see the tester’s intent. The case stayed open.

## Compare the outcomes

| Report | What happened | What the team could conclude |
| --- | --- | --- |
| [Access check](access-denied.json) | The website denied access. | The cause was unclear. |
| [Provider rejection](provider-rejected.json) | Groq returned HTTP 400. | The logs survived. Token use and cost are unknown. |
| [Log review](log-review.json) | The agent read 35 logs. | Successful and denied requests appeared together. The proposed cause lacked proof. |
| [Jury sign-in](jury-login.json) | One request returned HTTP 401. | A person still needs to confirm the test. |

<details>
<summary><strong>What do the report fields mean?</strong></summary>

| Field | Meaning |
| --- | --- |
| `id`, `started`, `agent`, `model` | Which investigation ran, when and with which model |
| `observations[].ref` | The label used to cite a record |
| `diagnosis.output` | A proposed cause, an alternative and a suggested check |
| `judge.output` | The judge’s verdict and supporting evidence |
| `timeline`, `graph.calls` | Steps that ran and graph tools used |
| `state`, `review_required` | Whether a person still needs to review the report |

**Check a citation.** In the jury case, match `graph.ref` and each `evidence_selection.selected_model_refs` entry to an observation. The model received 10 of 11 records.

**Read the units.** Packet sizes count characters. Model receipts count tokens. Metric totals accumulate within a run.

**Read the verdict.** A vote is a category, not a probability. Insufficient evidence blocks the recommendation. No repair ran in these cases.

</details>

[← Back to DDopS](../README.md)
