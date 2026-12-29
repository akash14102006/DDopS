# DDopS · Jury access

Use [your verified account](ACCOUNT-SETUP.md). The local administrator invites your verified email to the jury role. Open Account, accept the invitation and sign in again. Shared credentials are retired.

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

### Limits

Each investigation can use multiple model calls. Review [local request and token limits](usage.md) before enabling a hosted model.
