# AI and tool usage declaration

**Team DDopS · R.M.K Engineering College**  
Shaastra 2027 · Self-Healing Platform Hackathon

The four [recorded runs](../samples/history.json) below were captured on 24 December 2026 UTC. They are a selection from two local workspaces. The sample totals exclude other tests, developer tooling and organization-wide usage.

## Models

| Runtime | Identifier | Configuration |
| --- | --- | --- |
| Jury host | Qwen2.5-0.5B-Instruct, Q4_K_M GGUF | llama-cpp-python 0.3.19, CPU, ChatML, 2,048 context, 1,700 input guard, 225 output cap, temperature 0 |
| Optional Groq API | openai/gpt-oss-20b | Strict JSON schema, temperature 0.1, low reasoning effort, 900 completion tokens. The provider did not report a separate weights revision. |
| Diagnostic retrieval | Xenova/all-MiniLM-L6-v2 | Quantized ONNX, Transformers.js 3.8.1. Local similarity search over diagnostic labels. No chat completion. |
| Optional Ollama | User-selected installed local model | No Ollama calls in the four submitted investigations. |

The [asset manifest](../backend/scripts/assets.py) pins local files by SHA-256. Python uses LangGraph 1.3.6 and MCP 1.29.0. The Node observer uses MCP SDK 1.32.3. The graph projection runs on Neo4j Community 5.26.35.

## Receipts by investigation

| Investigation | Model | Attempts | Input | Output | Estimate in USD |
| --- | --- | ---: | ---: | ---: | ---: |
| [Automatic access check](../samples/access-denied.json) | Groq | 2 | 1,334 | 243 | 0.00031426 |
| [Provider rejection](../samples/provider-rejected.json) | Groq | 1 | Unknown | Unknown | Unknown |
| [Website logs](../samples/log-review.json) | Groq | 2 | 1,557 | 223 | 0.00034497 |
| [Jury sign-in](../samples/jury-login.json) | Local Qwen | 3 | 1,818 | 205 | Local compute unpriced |

Four successful Groq receipts account for **3,357 tokens** and an estimated **$0.00065923**. The rejected request returned HTTP 400 without a token receipt. Its cost remains unknown. The figures use the saved input and output prices of $0.17 and $0.36 per million tokens. The gateway has a separate $0.09 cached input rate when applicable. Provider invoices and current contract pricing are outside this report.

The local trace specialist used 205 input and 105 output tokens. Diagnosis used 875 and 68. The judge used 738 and 32. Their sum is **2,023 tokens**. A dashboard refresh, an evidence join or a rendered graph does not invoke the model.

## Prompts and evidence selection

The [graph](../backend/agents/graph.py) routes the selected evidence. These are the task instructions used in the trace workflow. Dynamic input is limited to the actual case.

* **Trace specialist** — “Locate the earliest failing span in the trace hierarchy. Separate downstream errors from upstream symptoms.”
* **Diagnosis** — “Answer the question as a reliability investigator. State a falsifiable hypothesis, alternative, missing proof and one safe read-only check. A log and its HTTP span describe one event. If unknown, say so.”
* **Judge** — “Independently challenge the proposal against the observations. Reject invented causes. Require positive counterevidence for a possible false alarm. Correlation alone is insufficient.”

The [local adapter](../backend/agents/local_model.py) restricts generation to a grammar with evidence-derived choices. The [Groq adapter](../backend/agents/groq_client.py) supplies the schema, redaction rules and citation restrictions. Both treat evidence as data. The reviewer sees observable steps and the proposed findings. Missing evidence, failed validation or an unsupported conclusion can leave the recommendation empty.

## Tool calls

The four reports each contain a successful graph read with three calls. That gives **12 recorded graph tool calls** in the sample. Each of `find_signals`, `inspect_signal` and `evidence_path` ran four times. The separate website MCP tools are `recent_logs`, `recent_traces`, `recent_metrics` and `trace_evidence`. Background health and discovery calls are outside the per-run graph counts. The four exports do not establish their total.

## External services and limits

* **Setup** downloads dependencies from npm, Python package indexes and the llama-cpp wheel host. Model weights come from Hugging Face. Neo4j and Prometheus come from their distribution sites. The launcher verifies runtime assets before use.
* **Local evaluation** runs the UI, APIs, OpenTelemetry, MCP, SQLite, Qwen, MiniLM, Neo4j and Prometheus on the workstation. The browser session lasts eight hours. Five failed login attempts per minute trigger a local cooldown.
* **Groq** is optional. An explicitly provided backend key allows filtered evidence and question text to leave the machine. Automatic cases can also consume that quota. Set credentials only on a trusted workstation. The jury launcher ignores the operator’s stored Windows and Key Vault credentials.
* **Local Groq policy** allows 20 requests and 8,000 tokens per rolling minute, 50 and 50,000 per rolling five hours, and 100 and 100,000 per UTC day. Unconfirmed usage retains a reservation. These are application settings. Groq can enforce additional limits.
* **Other integrations** include operator-managed Azure Key Vault, PostgreSQL, OTLP and optional Grafana monitoring. The submitted runs used local stores. FedEx remained disabled. There are no authorized shipment events in these samples.

## Scope

The repository records the runtime model IDs, installed versions, evidence and call receipts. Codex assisted with implementation, documentation and local verification. Development-session token accounting and a verified Astra 6.3 authoring session are unavailable. No development usage is included in the application receipts.

Logos identify the event participants. The [IIT Madras emblem](https://en.wikipedia.org/wiki/File:IIT_Madras_Logo.svg) and [FedEx mark](https://en.wikipedia.org/wiki/File:FedEx_Corporation_-_2016_Logo.svg) belong to their respective owners.

## Briefing assets

The photographs show the Memphis hub and aircraft. They provide logistics context only. All case screenshots come from the local DDopS evaluation.

* [Fedex at Memphis](https://commons.wikimedia.org/wiki/File:Fedex_at_Memphis.jpg) by Oyoyoy, [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/). The photograph retains its original license.
* [FedEx Super Hub 02](https://commons.wikimedia.org/wiki/File:FedEx_Super_Hub_02.jpg) by Dclemens1971, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
* The offline slides embed Inter, Lucide icons and the project's code-review and investigation illustrations. The PDF uses still frames. See [third-party notices](THIRD_PARTY_NOTICES.txt) and the [Lottie license](../frontend/public/ddops-motion/lottie-license.md).
