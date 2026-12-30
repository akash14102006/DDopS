![DDopS — Trace a failure back to the request](docs/ddops.svg)

<div align="center">

**Team DDopS** · R.M.K Engineering College<br>
Shaastra 2027 · IIT Madras × FedEx · Self-Healing Platform Hackathon

[**▶ Watch on YouTube**](https://youtu.be/rXyB7QBZ_CY)　·　[**Design PDF**](docs/design.pdf)　·　[**Jury briefing**](docs/briefing.pdf)　·　[**Explore a case**](samples/)

<a href="https://youtu.be/rXyB7QBZ_CY">
  <img src="https://i.ytimg.com/vi/rXyB7QBZ_CY/maxresdefault.jpg" width="640" alt="Watch DDopS AI trace delivery failures to their root cause on YouTube">
</a>

</div>

## What does DDopS do?

DDopS links each website error to its request. An AI agent proposes an explanation. A second agent checks the evidence. A person decides what to do.

| See the error | Follow the request | Check the finding |
| --- | --- | --- |
| A **log** records what happened. | A **trace** shows the steps the request took. | A **report** shows the evidence and what remains unknown. |

**Try it without installing anything.** [See why seven error entries represent four requests.](samples/#count-the-requests)

## Investigate a request

1. [Set up verified accounts](docs/ACCOUNT-SETUP.md) and join the local team as an invited reviewer or jury member.
2. Open **Website logs** and select a request to match its log and trace.
3. Select **Investigate trace** to review the evidence and download the report.

Choose **Groq · GPT-OSS 20B** for a model review or **Evidence only** for a run without an LLM. Groq receives your question, skill instructions and selected evidence. Check actual calls in **LLM observability**.

* **Files** scans code, logs and text for error patterns. File contents go to DDopS. Only structured findings reach the model.
* **Skills** adds short Markdown instructions for one run.
* **Plugins** reads current website signals through MCP.

[Upload formats and limits](docs/jury-access.md#agent-workspace)

[Zoho development site](https://ddops-50049432039.development.catalystappsail.in/about) · [Jury page](https://ddops-jury-prxzhzng.onslate.in/) · [Release checks](docs/ENTERPRISE.md)

New accounts start as private Viewers. Shared evidence requires an invitation and a permitted role. The development workspace can reset on restart. The Python worker still runs its previous release.

## Run it on Windows

Use **Windows x64**, **Node.js 24.22.1+ (24.x)** with npm, **Python 3.12** with `py`, **JDK 21** and `curl.exe`. Make sure `java` and `javac` are on your PATH.

Open PowerShell in the project folder and run

```powershell
npm start
```

1. Wait for the website and Python service to start.
2. Open [127.0.0.1:8787](http://127.0.0.1:8787) or the address printed by the launcher.
3. [Configure SMTP or Google sign-in](docs/ACCOUNT-SETUP.md). Use your own verified account. New viewers need an invitation for shared investigations.

> **First launch** downloads about 760 MB of models and services, plus dependencies. Allow several GB of free space. Later launches reuse your history.

The default model runs locally. No paid API key or sign-in file is needed. Press **Ctrl+C** to stop.

## Investigate your first request

| Step | Where to click | What to look for |
| :---: | --- | --- |
| 1 | **Agent workspace → Website logs** | Pick a request. Clear *Errors only* to see successful requests too. |
| 2 | **Investigate trace** | Match the log and trace using their trace and span IDs. |
| 3 | **Investigation steps** | Read the proposed cause, the judge’s verdict and the cited records. |
| 4 | **Knowledge graph** | Follow a connection back to its evidence. |

The feed shows up to 100 recent logs from the last 15 minutes of this run. **LLM observability** shows model usage. Refreshing it consumes no model tokens.

## Jury resources

| I want to… | Open |
| --- | --- |
| Watch the walkthrough | [YouTube](https://youtu.be/rXyB7QBZ_CY) · [Offline MP4](docs/walkthrough.mp4) |
| Understand the design in four pages | [Technical design](docs/design.pdf) |
| Follow an investigation | [Briefing, page 4](docs/briefing.pdf#page=4) or [animated slides](docs/briefing.html) |
| Inspect the saved evidence | [Error logs](samples/error-logs.jsonl) · [Run history](samples/history.json) |
| Review models, prompts and costs | [AI and tool usage](docs/usage.md) |

Download the animated slides and open them locally. Use the arrow keys to navigate. The demo labels sped-up sections.

## Team DDopS

**R.M.K Engineering College**

| Member | LinkedIn profile |
| --- | --- |
| **Akash M** | [akash14102006 ↗](https://www.linkedin.com/in/akash14102006/) |
| **Buvanraj V** | [buvanraj-v- ↗](https://www.linkedin.com/in/buvanraj-v-/) |
| **Baby PA** | [babyadikesavalu ↗](https://www.linkedin.com/in/babyadikesavalu/) |
| **Fatima Riya V** | [fatima-riya-v-s-b7a467333 ↗](https://www.linkedin.com/in/fatima-riya-v-s-b7a467333/) |

## Setup and developer notes

<details>
<summary><strong>Installation and busy ports</strong></summary>

`npm start` installs dependencies, checks downloads, compiles the Neo4j helper and builds the website. Use `npm run setup` to install without starting.

| Service | Port | Setting |
| --- | ---: | --- |
| Website and API | 8787 | `PORT` |
| Agents | 8791 | `DDOPS_AGENT_PORT` |
| Metrics | 19090 | `DDOPS_METRICS_PORT` |

* **Busy port?** Stop the other instance or set a new port before starting. For example, run `$env:PORT = "8788"` in PowerShell.
* **Sign-in failed?** Use the exact IP address and port printed by the launcher.
* **Download failed?** Fix the connection and rerun setup. A failed checksum stops installation.

</details>

<details>
<summary><strong>Permissions, privacy and optional services</strong></summary>

* **Jury** can investigate and manage its own chats. It cannot approve changes, issue keys or enable FedEx.
* **Administrators** enroll an authenticator. The [first admin](docs/ACCOUNT-SETUP.md) is granted from the database host.
* **FedEx** starts disabled. The project includes no shipment records or carrier credentials.
* **Groq** is optional. The server reads `GROQ_API_KEY`. Hosted calls send selected evidence and may incur charges. Automatic hosted reviews require explicit opt-in. [Review limits.](docs/usage.md)

Keep this single-worker evaluation build on your own machine. Use no private operational data. Hosting, tenant isolation, failover and live carrier operations need separate testing.

</details>

<details>
<summary><strong>Find the code</strong></summary>

| Folder | Purpose |
| --- | --- |
| [frontend](frontend/) | Website and agent workspace |
| [backend/src](backend/src/) | API, access rules and delivery logic |
| [backend/observer](backend/observer/) | OpenTelemetry capture and read-only MCP tools |
| [backend/agents](backend/agents/) | LangGraph agents, local Qwen and Groq |
| [backend/graph](backend/graph/) | Neo4j relationships and 3D viewer |
| [backend/scripts](backend/scripts/) | Startup, builds and live updates |
| [backend/drizzle](backend/drizzle/) | Database changes |

</details>

<details>
<summary><strong>Run the tests</strong></summary>

After setup, run these commands from the project folder in PowerShell.

```powershell
npm test
npm --prefix backend/graph test
Push-Location backend/agents
.\.venv\Scripts\python.exe -m unittest test_groq test_integration
Pop-Location
```

Run `npm --prefix backend run test:accounts` with Google Chrome installed for the isolated browser and TLS email test. No external inbox is contacted.

</details>

[Third-party notices](docs/THIRD_PARTY_NOTICES.txt)
