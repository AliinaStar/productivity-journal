"""Langfuse observability setup (Langfuse v3 / OpenTelemetry SDK).

Privacy invariant — this is a journaling app. The report prompts are built
from users' personal diary entries (see ``create_report`` and ``summarizer``),
so trace inputs and outputs would otherwise carry that text off-box. The
shared client is configured with a global ``mask`` that redacts every
free-text input/output/metadata value before anything is exported. Langfuse
therefore only ever stores non-content signals — token usage, cost, latency,
model, call structure, error status — plus the explicit non-sensitive tags we
attach per trace (period type, internal user id, report id).

The mask only touches observation input/output/metadata. Trace-level
attributes set through ``langfuse_*`` keys and the remaining root metadata of a
LangChain run are *propagated* attributes (OTel span attributes) and are
exported as-is — so :func:`report_trace` puts only internal ids, period
names and dates there, never anything a user wrote.
"""

from collections.abc import Iterator
from contextlib import contextmanager
from datetime import date
from functools import lru_cache
from typing import Any

from langfuse import Langfuse, propagate_attributes
from langfuse.langchain import CallbackHandler

from src.core.settings import get_settings


def _mask(*, data: Any, **_: Any) -> Any:
    """Redact all free text so no diary content leaves the process.

    Langfuse calls this for every input/output/metadata value it exports
    (signature is keyword-only ``data`` in the v3 SDK). We keep the *shape* —
    a marker with the original length — so a trace still shows "text was here,
    N chars" without the text itself. The numbers we actually care about
    (token usage, latency, cost, model) are tracked on separate observation
    fields that are never routed through here, so they stay intact.
    """
    if isinstance(data, str):
        return f"<redacted:{len(data)}chars>"
    if isinstance(data, dict):
        return {key: _mask(data=value) for key, value in data.items()}
    if isinstance(data, (list, tuple)):
        return [_mask(data=item) for item in data]
    return data


@lru_cache(maxsize=1)
def _client() -> Langfuse | None:
    """Initialise and cache the singleton Langfuse client, or ``None`` when unconfigured.

    Returning ``None`` rather than raising keeps tracing entirely optional:
    development and any deploy without Langfuse keys run untouched. Constructing
    ``Langfuse(...)`` registers the global client that a bare ``CallbackHandler()``
    binds to, so this must run before any handler is created.
    """
    settings = get_settings()
    if not (settings.langfuse_public_key and settings.langfuse_secret_key):
        return None
    return Langfuse(
        public_key=settings.langfuse_public_key,
        secret_key=settings.langfuse_secret_key,
        host=settings.langfuse_base_url or None,
        mask=_mask,
    )


def langfuse_enabled() -> bool:
    """True when Langfuse keys are configured."""
    return _client() is not None


def get_langfuse_callbacks() -> list[CallbackHandler]:
    """LangChain callbacks list — empty when Langfuse is unconfigured.

    Lets call sites stay unconditional::

        config={"callbacks": get_langfuse_callbacks(), "metadata": {...}}

    The bare ``CallbackHandler()`` inherits auth from the singleton created in
    ``_client()`` (which ``langfuse_enabled()`` guarantees has run first).
    """
    if not langfuse_enabled():
        return []
    return [CallbackHandler()]


def flush_langfuse() -> None:
    """Flush buffered events. Call on app shutdown so nothing is lost.

    The SDK batches events and exports them asynchronously; without a flush on
    teardown the last batch can be dropped.
    """
    client = _client()
    if client is not None:
        client.flush()


def report_trace_name(period: str) -> str:
    """Langfuse trace name of one report run, e.g. ``report-week``."""
    return f"report-{period}"


@contextmanager
def report_trace(
    *,
    user_id: int,
    period: str,
    report_id: int,
    attempt: int,
    period_start: date,
    period_end: date,
) -> Iterator[dict[str, Any]]:
    """Trace one report-generation pipeline run; yields its LangChain config.

    Usage::

        with report_trace(...) as config:
            await pipeline.ainvoke(inputs, config=config)

    Every model call of the run lands in a single Langfuse trace, and every
    observation in it (not only the root) carries:

    - **trace name** ``report-<period>`` — cost per report type;
    - **user id** — the internal user id;
    - **session id** ``report-<report_id>`` — groups every attempt of the same
      report, so a retried report shows its whole cost in one place;
    - **metadata** ``report_id``, ``period``, ``period_start``, ``period_end``,
      ``attempt``, and **tags** ``period:<period>``, ``report:<report_id>``.

    The metadata is set only at trace level via ``propagate_attributes``. It
    is kept out of the LangChain config metadata, which LangChain copies onto
    every child observation, where the mask would turn it into redacted noise.

    Why a context manager and not only ``langfuse_*`` config metadata: the
    Langfuse LangChain handler applies those keys by entering
    ``propagate_attributes`` inside its own ``on_chain_start`` callback, and in
    an async run LangChain executes sync handlers in a copied context, so the
    attributes reached the root span only. The nested LLM generations — where
    the cost is — were left without trace name or user id, and Langfuse's
    per-observation filters and aggregations could not attribute them.
    Entering ``propagate_attributes`` here, in the task that awaits the
    pipeline, puts the attributes in the context every child span starts from.

    Propagated values must be US-ASCII strings of at most 200 chars (the SDK
    drops anything else), hence the ``str()`` everywhere. When Langfuse is not
    configured nothing is entered and the config has no callbacks, so call
    sites stay unconditional.
    """
    name = report_trace_name(period)
    user = str(user_id)
    session = f"report-{report_id}"
    tags = [f"period:{period}", f"report:{report_id}"]
    metadata = {
        "report_id": str(report_id),
        "period": period,
        "period_start": period_start.isoformat(),
        "period_end": period_end.isoformat(),
        "attempt": str(attempt),
    }
    config: dict[str, Any] = {
        "callbacks": get_langfuse_callbacks(),
        "run_name": name,
        "metadata": {
            "langfuse_trace_name": name,
            "langfuse_user_id": user,
            "langfuse_session_id": session,
            "langfuse_tags": tags,
        },
    }
    if not config["callbacks"]:
        yield config
        return
    with propagate_attributes(
        trace_name=name,
        user_id=user,
        session_id=session,
        tags=tags,
        metadata=metadata,
    ):
        yield config
