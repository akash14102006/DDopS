# DDopS

**Team DDopS · R.M.K Engineering College**  
Shaastra 2027 · IIT Madras × FedEx · Self-Healing Platform Hackathon

A failed sign-in can be an expected rejection or the first symptom of an outage. DDopS lets a reviewer start with a live request, inspect its trace and check the model’s conclusion against the original records.

[Technical design](docs/design.pdf) · [Jury briefing](docs/briefing.pdf) · [Animated slides](docs/briefing.html) · [Walkthrough](docs/walkthrough.mp4) · [Usage declaration](docs/usage.md) · [Investigation history](samples/history.json)

* **Technical design** · See how seven HTTP 401 entries map to four requests (p. 1), how DDopS builds a report (p. 2), when it withholds a diagnosis (p. 3) and which acceptance tests passed locally (p. 4). Each page links to supporting records or code.
* **Jury briefing** · Start on page 3 for the agent diagram or page 4 to follow a rejected sign-in through review. For animations, download the HTML file and open it locally. Use the arrow keys to move between slides and select a screenshot to enlarge it.

## Run locally

Use a fresh checkout on **Windows x64** with Node.js 24, npm, Python 3.12 with the `py` launcher, JDK 21 with `java` and `javac` on PATH, and `curl.exe`. Allow several GB of free space. The first launch needs internet access to install dependencies and download about 760 MB of model and service archives.

From the repository root run

```powershell
npm start
```

Open [127.0.0.1:8787](http://127.0.0.1:8787). Use the login ID **jury** and the password provided privately to evaluators. The jury build uses local Qwen by default. No sign-in file or paid API key is required. The first run creates a dedicated workspace. A later launch reuses its history.

The command installs the locked JavaScript packages and Python dependencies, checks model and service downloads, compiles the Neo4j helper, builds the frontend and starts the services. Wait for the website and Python startup messages before investigating. Press **Ctrl+C** to stop. Use `npm run setup` to install without starting.

| Service | Loopback port | Override |
| --- | ---: | --- |
| Website and API | 8787 | PORT |
| LangGraph companion | 8791 | DDOPS_AGENT_PORT |
| Prometheus | 19090 | DDOPS_METRICS_PORT |

If a port is busy, stop the other instance or set distinct port overrides in PowerShell before starting. Open the URL printed by the launcher. Use the exact IP address shown for the session cookie and origin checks. If an install fails, fix the reported dependency or connection and rerun the command. A checksum mismatch blocks installation.

## Review one request

1. In **Agent workspace**, open **Website logs**. Clear *Errors only* to inspect successful requests too. The live feed covers up to 100 recent logs in the last 15 minutes of this server run.
2. Select a row. Compare its trace ID and span ID with the matching request log. Choose **Investigate trace**.
3. Expand **Investigation steps**. The local worker may be processing another case. Inspect the cited records, judge’s verdict and report when the run finishes.
4. Open **LLM observability** for receipts or **Knowledge graph** for relationships. Reading the dashboard does not make a model request.

In the [recorded test](samples/jury-login.json) an incorrect password produced one real 401. The agent could verify the denial but lacked the tester’s intent. It flagged a possible false alarm and left the case open. The [sample files](samples/) stay separate from live telemetry. The walkthrough shortens waiting periods and labels the playback speed.

## Repository map

| Location | Contents |
| --- | --- |
| [frontend](frontend/) | Sign-in form, workspace, live logs, dashboard and local motion assets |
| [backend/src](backend/src/) | Request handlers, role checks, delivery rules and optional carrier integration |
| [backend/observer](backend/observer/) | OpenTelemetry capture, SQLite evidence and read-only MCP tools |
| [backend/agents](backend/agents/) | Python LangGraph, prompts, local inference, Groq gateway and request ledger |
| [backend/graph](backend/graph/) | Evidence projection, graph tools and 3D viewer |
| [backend/scripts](backend/scripts/) | HTTP server, streaming, service supervision and build tools |
| [backend/drizzle](backend/drizzle/) | Ordered schema migrations |
| [samples](samples/) | Redacted errors, four reports and chronological history |

## Access and configuration

* **Jury** can investigate, inspect reports and manage its own chats. Administrative settings, approval, key issuance and carrier activation are blocked. The shared credential is for isolated evaluation only. Anyone who controls a local checkout can change its code. Keep this build off public networks and do not use private operational data.
* **Operator** mode remains available in a separate fresh checkout. Run `npm run setup` and then `npm --prefix backend start` there. Keep the operator session and role configuration private. The launcher rejects mixed data directories.
* **FedEx** remains disabled. The interface includes the operator switch, but no carrier credentials or shipment records ship with this repository.
* **Groq** is optional. Setting a backend `GROQ_API_KEY` before launch enables hosted inference and can incur usage for automatic investigations. Never share a key with the jury. Review the [prompts, providers and limits](docs/usage.md) before enabling it.

## Verification

After setup, run `npm test` from the root. Run the Python suite from `backend/agents` with `.\.venv\Scripts\python.exe -m unittest test_groq test_integration`. To check a running jury instance, supply the private password through the process environment as `DDOPS_JURY_PASSWORD` and run `node backend/tests/jury.live.mjs`. That test creates real sign-in and authorization events.

The application uses one local worker and a local data store. Hosted deployment, multi-tenant security, failover and live carrier operations require separate verification.

## Team

[Akash M](https://www.linkedin.com/in/akash14102006/) · [Buvanraj V](https://www.linkedin.com/in/buvanraj-v-/) · [Baby PA](https://www.linkedin.com/in/babyadikesavalu/) · [Fatima Riya V](https://www.linkedin.com/in/fatima-riya-v-s-b7a467333/)

[Third-party notices](docs/THIRD_PARTY_NOTICES.txt)
