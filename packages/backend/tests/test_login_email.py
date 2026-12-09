"""Unit tests for the login-code email: language resolution and rendering."""

import asyncio
import re

import pytest

from src.core import email as email_module
from src.core.login_email import (
    format_validity,
    language_from_user_language,
    normalize_email_language,
    render_login_code_email,
)
from src.core.settings import get_settings


# ---- language resolution ---------------------------------------------------

@pytest.mark.parametrize(
    ("value", "expected"),
    [
        ("uk", "uk"),
        ("UK", "uk"),
        ("uk-UA", "uk"),
        ("uk_UA", "uk"),
        (" en ", "en"),
        ("en-GB", "en"),
        ("en_US", "en"),
        ("pl", None),
        ("ukr", None),
        ("", None),
        (None, None),
    ],
)
def test_normalize_email_language(value, expected):
    assert normalize_email_language(value) == expected


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        ("Ukrainian", "uk"),
        ("ukrainian", "uk"),
        ("English", "en"),
        ("Polish", None),
        ("", None),
        (None, None),
    ],
)
def test_language_from_user_language(value, expected):
    assert language_from_user_language(value) == expected


# ---- validity text ---------------------------------------------------------

@pytest.mark.parametrize(
    ("minutes", "uk", "en"),
    [
        (1, "1 хвилину", "1 minute"),
        (3, "3 хвилини", "3 minutes"),
        (5, "5 хвилин", "5 minutes"),
        (10, "10 хвилин", "10 minutes"),
        (11, "11 хвилин", "11 minutes"),
        (12, "12 хвилин", "12 minutes"),
        (21, "21 хвилину", "21 minutes"),
        (22, "22 хвилини", "22 minutes"),
        (90, "90 хвилин", "90 minutes"),
        (60, "1 годину", "1 hour"),
        (120, "2 години", "2 hours"),
        (300, "5 годин", "5 hours"),
    ],
)
def test_format_validity(minutes, uk, en):
    assert format_validity(minutes, "uk") == uk
    assert format_validity(minutes, "en") == en


# ---- rendering -------------------------------------------------------------

def test_render_ukrainian():
    r = render_login_code_email("482913", "uk", ttl_minutes=10)
    assert r.subject == "Твій код для входу в Litopys"
    for body in (r.html, r.text):
        assert "Привіт!" in body
        assert "482913" in body
        assert "Код дійсний 10 хвилин" in body
        assert "Якщо вхід був не від тебе, просто проігноруй цей лист" in body
        assert "без коду ніхто не зможе увійти" in body
    assert '<html lang="uk">' in r.html


def test_render_english():
    r = render_login_code_email("482913", "en", ttl_minutes=10)
    assert r.subject == "Your Litopys sign-in code"
    for body in (r.html, r.text):
        assert "Hi!" in body
        assert "482913" in body
        assert "valid for 10 minutes" in body
        assert "If this sign-in wasn" in body
        assert "ignore this email" in body
        assert "nobody can sign in to your account without this code" in body
    assert '<html lang="en">' in r.html
    assert "If this sign-in wasn't you" in r.text
    assert "If this sign-in wasn&#x27;t you" in r.html


def test_render_ttl_comes_from_argument():
    r = render_login_code_email("000111", "uk", ttl_minutes=15)
    assert "15 хвилин" in r.text and "15 хвилин" in r.html
    assert "10 хвилин" not in r.text


def test_render_code_is_large_and_monospace():
    r = render_login_code_email("482913", "en", ttl_minutes=10)
    m = re.search(r'<div style="([^"]*)">482913</div>', r.html)
    assert m is not None
    style = m.group(1)
    assert "monospace" in style
    assert "letter-spacing" in style
    size = int(re.search(r"font-size:(\d+)px", style).group(1))
    assert size >= 28


def test_render_is_self_contained():
    r = render_login_code_email("482913", "uk", ttl_minutes=10)
    lowered = r.html.lower()
    # No external images, stylesheets or remote resources of any kind.
    assert "<img" not in lowered
    assert "<link" not in lowered
    assert "http://" not in lowered and "https://" not in lowered
    assert "<style" not in lowered  # inline styles only
    assert '<meta name="color-scheme" content="light">' in r.html
    assert "mso-hide:all" in r.html


def test_render_escapes_dynamic_values():
    r = render_login_code_email('<b>"x"</b>', "en", ttl_minutes=10)
    assert "<b>" not in r.html
    assert "&lt;b&gt;&quot;x&quot;&lt;/b&gt;" in r.html


def test_plain_text_has_no_markup():
    r = render_login_code_email("482913", "uk", ttl_minutes=10)
    assert "<" not in r.text and ">" not in r.text
    assert "\n482913\n" in r.text


# ---- sending ---------------------------------------------------------------

def test_send_login_code_builds_resend_params(monkeypatch):
    """No real email: the Resend SDK call is replaced with a recorder."""
    settings = get_settings()
    monkeypatch.setattr(settings, "otp_expire_minutes", 20)
    monkeypatch.setattr(settings, "email_from", "noreply@example.com")
    calls: list[dict] = []

    def _fake_send(params):
        calls.append(params)
        return {"id": "test-id"}

    monkeypatch.setattr(email_module.resend.Emails, "send", _fake_send)

    asyncio.run(email_module.send_login_code("u@example.com", "123456", "uk"))

    assert len(calls) == 1
    params = calls[0]
    assert params["to"] == ["u@example.com"]
    assert params["from"] == "noreply@example.com"
    assert params["subject"] == "Твій код для входу в Litopys"
    assert "123456" in params["html"] and "123456" in params["text"]
    assert "20 хвилин" in params["text"]


def test_send_login_code_defaults_to_english(monkeypatch):
    calls: list[dict] = []
    monkeypatch.setattr(
        email_module.resend.Emails, "send", lambda p: calls.append(p) or {"id": "x"}
    )
    asyncio.run(email_module.send_login_code("u@example.com", "123456"))
    assert calls[0]["subject"] == "Your Litopys sign-in code"


def test_send_login_code_raises_on_resend_error(monkeypatch):
    monkeypatch.setattr(email_module.resend.Emails, "send", lambda p: {"error": "x"})
    with pytest.raises(RuntimeError):
        asyncio.run(email_module.send_login_code("u@example.com", "123456", "en"))
