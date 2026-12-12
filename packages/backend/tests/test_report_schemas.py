"""Shape of the structured LLM output per report period (no LLM, no DB).

Weekly reports dropped the "What worked" section; month and year reports keep
it. These pin both sides so the section neither creeps back into the weekly
schema/prompt nor disappears from the longer reports by accident.
"""

import pytest

from src.rag.prompts.month_report import MONTH_SYSTEM_TEMPLATE
from src.rag.prompts.week_report import WEEK_SYSTEM_TEMPLATE, WEEK_USER_TEMPLATE
from src.rag.prompts.year_report import YEAR_SYSTEM_TEMPLATE
from src.rag.schemas import MonthReport, WeekReport, YearReport


def _week_payload() -> dict:
    return {
        "title": "Weekly Report 07.04 – 13.04",
        "summary": "A steady week.",
        "goals": [{"goal_id": 1, "name": "Run", "summary": "Ran twice."}],
        "tone": {"word": "Steady", "scale": 3, "description": "Even pace."},
    }


def test_week_schema_has_no_what_worked():
    assert "what_worked" not in WeekReport.model_fields
    assert "what_worked" not in WeekReport.model_json_schema()["properties"]


def test_week_report_validates_without_what_worked_and_never_emits_it():
    report = WeekReport.model_validate(_week_payload())
    assert "what_worked" not in report.model_dump()


def test_week_report_ignores_legacy_what_worked():
    # Shape of weekly rows stored before the section was removed.
    payload = _week_payload() | {
        "what_worked": [{"title": "Mornings", "description": "Quiet time."}] * 2
    }
    report = WeekReport.model_validate(payload)
    assert "what_worked" not in report.model_dump()


def test_week_prompt_does_not_ask_for_what_worked():
    for template in (WEEK_SYSTEM_TEMPLATE, WEEK_USER_TEMPLATE):
        assert "what_worked" not in template
        assert "what worked" not in template.lower()


@pytest.mark.parametrize("schema", [MonthReport, YearReport])
def test_month_and_year_schemas_keep_what_worked(schema):
    field = schema.model_fields["what_worked"]
    assert field.is_required()
    assert "what_worked" in schema.model_json_schema()["required"]


@pytest.mark.parametrize("template", [MONTH_SYSTEM_TEMPLATE, YEAR_SYSTEM_TEMPLATE])
def test_month_and_year_prompts_keep_what_worked(template):
    assert "what_worked[].title" in template
    assert "what_worked[].description" in template
