"""Single workspace. Allowlisted, redacted evidence only."""

import asyncio
import hashlib
import itertools
import json
import os
import statistics
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Annotated, Literal

from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, model_validator

Tag = Annotated[str, Field(pattern=r"^[a-zA-Z0-9_.:-]{1,75}$")]
Trace = Annotated[str, Field(pattern=r"^[0-9a-f]{32}$")]
Span = Annotated[str, Field(pattern=r"^[0-9a-f]{16}$")]


def now():
    return datetime.now(UTC)


def stamp():
    return now().isoformat(timespec="milliseconds")


def digest(obj):
    return hashlib.sha256(json.dumps(obj, sort_keys=True).encode()).hexdigest()[:24]


class Event(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)
    id: Tag
    service: Tag
    signal: Literal["metric", "log", "trace", "sql", "code", "delivery", "heartbeat", "file"]
    observed_at: AwareDatetime
    trace_id: Trace | None = None
    span_id: Span | None = None
    parent: Span | None = None
    method: Tag | None = None
    group: Tag | None = None
    status: int | None = Field(default=None, ge=0, le=599)
    ms: float | None = Field(default=None, ge=0)
    result: Tag | None = None
    run: Tag | None = None
    metric: Tag | None = None
    total: float | None = Field(default=None, ge=0)
    level: Tag | None = None
    event: Tag | None = None
    sql_code: Tag | None = None
    rule: Tag | None = None
    file_line: int | None = Field(default=None,ge=1)
    file_number: int | None = Field(default=None,ge=1)
    file_kind: Tag | None = None
    fingerprint: Tag | None = None
    revision: Tag | None = None
    symbol: Tag | None = None
    parcel_hash: Annotated[str, Field(pattern=r"^[a-f0-9]{32,64}$")] | None = None
    customer_stage: Literal["accepted","in_transit","out_for_delivery","exception","delivered","cancelled"] | None = None
    stage: (
        Literal[
            "accepted",
            "in_transit",
            "out_for_delivery",
            "exception",
            "delivered",
            "cancelled",
        ]
        | None
    ) = None
    due: AwareDatetime | None = None
    lat: float | None = Field(default=None,ge=-90,le=90)
    lon: float | None = Field(default=None,ge=-180,le=180)

    @model_validator(mode="after")
    def check(self):
        if (self.lat is None)!=(self.lon is None) or (self.lat is not None and self.signal!='delivery'):
            raise ValueError('An observed delivery location requires both coordinates')
        required = {
            "file":["file_kind","file_line","file_number","rule"],
            "trace": ["trace_id", "span_id"],
            "sql": ["trace_id", "sql_code", "fingerprint"],
            "code": ["revision", "symbol", "trace_id"],
            "delivery": ["parcel_hash", "stage"],
            "metric": ["metric", "total", "result", "run"],
            "log": ["event", "level"],
            "heartbeat": ["due"],
        }
        if any(getattr(self, item) is None for item in required[self.signal]):
            raise ValueError("Missing evidence fields")
        if self.observed_at > now() + timedelta(seconds=30) or (
            self.due and self.due <= self.observed_at
        ):
            raise ValueError("Invalid clock or deadline")
        if self.signal == "trace" and self.status is None and self.ms is None:
            raise ValueError("No span measurement")
        return self

    def row(self):
        data = self.model_dump(mode="json", exclude_none=True)
        for k in ["observed_at", "due"]:
            if k in data:
                data[k] = (
                    getattr(self, k).astimezone(UTC).isoformat(timespec="milliseconds")
                )
        data["ref"] = digest([self.service, self.signal, self.id] if self.signal in ("delivery","heartbeat") else [self.service, self.signal, self.id, data["observed_at"]])
        return data


async def read_mcp(service, trace=None):
    server = Path(
        os.getenv("DDOPS_MCP_SERVER", Path(__file__).parent / "observer" / "mcp.cjs")
    ).resolve(strict=True)
    params = StdioServerParameters(command="node", args=[str(server)])
    async with (
        asyncio.timeout(12),
        stdio_client(params) as (r, w),
        ClientSession(r, w) as client,
    ):
        await client.initialize()
        tools = {t.name for t in (await client.list_tools()).tools}
        queries = {
            k: {"minutes": 15, "limit": 30}
            for k in ["recent_traces", "recent_metrics", "recent_logs"]
        }
        if trace:
            queries["trace_evidence"] = {"trace_id": trace}
        rows, counts = {}, {}
        for name, args in queries.items():
            if name not in tools:
                raise ValueError("Tool unavailable")
            out = await client.call_tool(name, args)
            if out.isError or len(out.content[0].text) > 128000:
                raise ValueError("Tool failed")
            data = json.loads(out.content[0].text)["rows"]
            counts[name] = len(data)
            for item in data[:30]:
                if item["service"] != service:
                    continue
                x = Event.model_validate({**item, "id": str(item["id"])}).row()
                rows[x["ref"]] = x
        return list(rows.values()), counts


def problems(rows, at):
    """Find candidates. Absence needs an explicit expectation, never assume a shipment stopped."""
    latest, base = {}, {}
    for x in sorted(rows, key=lambda r: r["observed_at"]):
        s = x["signal"]
        if s in ("heartbeat", "delivery"):
            latest[s, x["service"], x.get("parcel_hash")] = x
            continue
        if s=="file" and x["rule"]!="inventory":
            yield x["rule"],x
        if s == "sql":
            yield "database_error", x
        if s == "log" and x.get("level") in ("ERROR", "FATAL"):
            yield "error_log", x
        if s == "trace":
            code = x.get("status", 200)
            if code == 0:
                yield "aborted", x
            elif code >= 500:
                yield "server_error", x
            elif code >= 400:
                yield "client_error", x
            elif "ms" in x:
                b = base.setdefault((x["service"], x.get("method"), x.get("group")), [])
                if len(b) >= 12:
                    q, _, p = statistics.quantiles(b, n=4, method="inclusive")
                    cutoff = max(250, p + 3 * (p - q))
                    if x["ms"] > cutoff:
                        yield (
                            "slow_span",
                            dict(x, threshold_ms=round(cutoff, 2), baseline_n=len(b)),
                        )
                b.append(x["ms"])
    for x in latest.values():
        if x.get("stage")=="delivered" and x.get("customer_stage") and x["customer_stage"]!="delivered":
            yield "display_mismatch", x
        if x.get("stage") in ("cancelled", "delivered"):
            continue
        if x.get("stage") == "exception":
            yield "reported_exception", x
        elif x.get("due", "~") < at:
            yield (
                (
                    "heartbeat_overdue"
                    if x["signal"] == "heartbeat"
                    else "missing_update"
                ),
                x,
            )


def select(rows, at, trace=None, parcel=None):
    rows = sorted(rows, key=lambda x: x["observed_at"])
    candidates = list(problems(rows, at))
    if parcel:
        ids = {
            r["trace_id"]
            for r in rows
            if r.get("parcel_hash") == parcel and r.get("trace_id")
        }
        rows = [
            r
            for r in rows
            if r.get("parcel_hash") == parcel or r.get("trace_id") in ids
        ]
    if trace:
        rows = [r for r in rows if r.get("trace_id") == trace]
    keys = {r["ref"] for r in rows}
    return rows, [(k, x) for k, x in candidates if x["ref"] in keys]


def summarize(role, rows):
    part = [x for x in rows if x["signal"] == role]
    if role=="api":
        part=[x for x in rows if x['signal']=='trace' and x.get('group','').startswith('api.')]
    if role=="file":
        return {"count":len(part),"refs":[x["ref"] for x in part],"locations":[[x["file_number"],x["file_line"],x["rule"]] for x in part]}
    meta = {}
    if role == "metric":
        groups = {}
        for x in part:
            groups.setdefault(
                tuple(x[k] for k in ["service", "run", "metric", "result"]), []
            ).append(x)
        meta["counters"] = [
            {
                "key": k,
                "latest": v[-1]["total"],
                "change": v[-1]["total"] - v[0]["total"]
                if len(v) > 1
                and all(a["total"] <= b["total"] for a, b in itertools.pairwise(v))
                else None,
                "refs": [v[0]["ref"], v[-1]["ref"]],
            }
            for k, v in groups.items()
        ]
    elif role == "log":
        groups = {}
        for x in part:
            groups.setdefault(
                (x["service"], x["level"], x["event"], x.get("status")), []
            ).append(x)
        meta["templates"] = [
            {"key": k, "count": len(v), "first": v[0]["ref"], "last": v[-1]["ref"],"first_at":v[0]["observed_at"],"last_at":v[-1]["observed_at"]}
            for k, v in groups.items()
        ]
    elif role == "trace":
        index = {(x["trace_id"], x["span_id"]): x["ref"] for x in part}
        meta["broken_context"]=[x["ref"] for x in part if x.get("parent") and (x["trace_id"],x["parent"]) not in index]
        meta["call_edges"] = [
            {"from": index[x["trace_id"], x["parent"]], "to": x["ref"]}
            for x in part
            if (x["trace_id"], x.get("parent")) in index
            and x.get("parent") != x["span_id"]
        ]
        meta["matched_logs"] = [
            x["ref"]
            for x in rows
            if x["signal"] == "log" and (x.get("trace_id"),x.get("span_id")) in index
        ]
    elif role == "delivery":
        paths = {}
        for x in part:
            paths.setdefault(x["parcel_hash"], []).append(
                [x["observed_at"], x["stage"], x["ref"]]
            )
        meta["timelines"] = paths
    return {"count": len(part), "refs": [x["ref"] for x in part], **meta}
