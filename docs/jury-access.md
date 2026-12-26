# DDopS · Jury access

[**Open DDopS with the public password filled in →**](https://ddops-50049432039.development.catalystappsail.in/#public-jury)

| Login ID | Public jury password |
| --- | --- |
| `jury` | `Trace2027` |

Select **Open workspace**. You can also copy the password into the original sign-in tab.

**Try it** — Open **Website logs**, pick a request and select **Investigate trace**.

Each public session has its own history. The shared pass opens Groq, website telemetry, the knowledge graph and aggregate metrics. Individual API logs require a private invitation.

## Agent workspace

* **Files** → Add files or review a folder. Select up to 300 supported source, log or text files, 750 KB each and 3.5 MB total. Exclude credentials and private data. The server scans files without executing them.
* **Skills** → Choose a focus or upload a short Markdown file. Use a heading or a front matter name and plain instructions. Keep the question and instructions under 385 characters combined. Skills require a model.
* **Plugins** → Choose signals or upload a JSON manifest. Each tool reads up to eight records from the current website run. The manifest cannot run code or connect to another server.

**Sample skill** · `SKILL.md`

```md
# Latency
Compare observed durations. Name the slowest request and cite the trace.
```

**Sample plugin** · `signals.json`

```json
{"name":"Website signals","tools":["recent_logs","recent_traces","recent_metrics"]}
```

Use **×** to remove a selection. The report lists the selected skill and actual tool counts. Groq receives your question, skill instructions and filtered evidence. Choose **Evidence only** to skip model calls.

### Public limits

| Rolling window | Per session | Shared across jury sessions |
| --- | --- | --- |
| Minute | 3 investigations | 12 investigations |
| 5 hours | 8 AI investigations | 16 AI investigations |
| 24 hours | — | 36 AI investigations |

These caps use the current AppSail instance’s local history and reset on replacement. Each investigation can use multiple model calls. The agent service applies [separate request and token limits](usage.md).
