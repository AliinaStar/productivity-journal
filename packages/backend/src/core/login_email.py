"""Localized content of the one-time login-code email.

Pure rendering only (no I/O), so it can be unit-tested without Resend. The
language is the app's UI language (``uk`` / ``en``) — not ``user.language``,
which is the free-form report-generation language ("Ukrainian", "Polish", …).
"""

import html
from dataclasses import dataclass
from typing import Literal

EmailLanguage = Literal["uk", "en"]

# Matches the app's i18n ``fallbackLng`` — used when nothing better is known.
DEFAULT_EMAIL_LANGUAGE: EmailLanguage = "en"


@dataclass(frozen=True)
class RenderedEmail:
    subject: str
    html: str
    text: str


def normalize_email_language(value: str | None) -> EmailLanguage | None:
    """Map a client locale tag (``uk``, ``uk-UA``, ``en_US`` …) to a supported
    email language, or ``None`` when it is missing or unsupported."""
    if not value:
        return None
    primary = value.strip().replace("_", "-").split("-", 1)[0].lower()
    if primary == "uk":
        return "uk"
    if primary == "en":
        return "en"
    return None


def language_from_user_language(value: str | None) -> EmailLanguage | None:
    """Map the stored ``user.language`` (an English language name such as
    "Ukrainian") to an email language, or ``None`` if it isn't uk/en."""
    name = (value or "").strip().lower()
    if name.startswith("ukrain"):
        return "uk"
    if name.startswith("english"):
        return "en"
    return None


def _uk_plural(n: int, one: str, few: str, many: str) -> str:
    if n % 10 == 1 and n % 100 != 11:
        return one
    if 2 <= n % 10 <= 4 and not 12 <= n % 100 <= 14:
        return few
    return many


def format_validity(minutes: int, lang: EmailLanguage) -> str:
    """Human-readable duration for "the code is valid for …" (accusative in uk)."""
    if minutes >= 60 and minutes % 60 == 0:
        hours = minutes // 60
        if lang == "uk":
            return f"{hours} {_uk_plural(hours, 'годину', 'години', 'годин')}"
        return f"{hours} hour" if hours == 1 else f"{hours} hours"
    if lang == "uk":
        return f"{minutes} {_uk_plural(minutes, 'хвилину', 'хвилини', 'хвилин')}"
    return f"{minutes} minute" if minutes == 1 else f"{minutes} minutes"


_TEXTS: dict[EmailLanguage, dict[str, str]] = {
    "uk": {
        "subject": "Твій код для входу в Litopys",
        "greeting": "Привіт!",
        "intro": "Ось твій код для входу в Litopys:",
        "validity": (
            "Код дійсний {validity} і спрацює лише один раз. "
            "Введи його в застосунку на екрані входу."
        ),
        "not_you": (
            "Якщо вхід був не від тебе, просто проігноруй цей лист — "
            "без коду ніхто не зможе увійти у твій акаунт."
        ),
        "dont_share": "Нікому не повідомляй цей код.",
        "signature": "Команда Litopys",
        "footer": "Цей лист надіслано автоматично — відповідати на нього не потрібно.",
    },
    "en": {
        "subject": "Your Litopys sign-in code",
        "greeting": "Hi!",
        "intro": "Here is your code to sign in to Litopys:",
        "validity": (
            "The code is valid for {validity} and works only once. "
            "Enter it on the sign-in screen in the app."
        ),
        "not_you": (
            "If this sign-in wasn't you, just ignore this email — "
            "nobody can sign in to your account without this code."
        ),
        "dont_share": "Never share this code with anyone.",
        "signature": "The Litopys team",
        "footer": "This email was sent automatically — no need to reply.",
    },
}


def render_login_code_email(
    code: str, lang: EmailLanguage, ttl_minutes: int
) -> RenderedEmail:
    """Build the subject, HTML and plain-text bodies of the login-code email.

    The HTML is table-based with inline styles only (no external images or
    stylesheets) so it renders consistently across email clients. Every
    interpolated value is HTML-escaped.
    """
    t = _TEXTS[lang]
    validity = t["validity"].format(validity=format_validity(ttl_minutes, lang))

    text = "\n\n".join(
        [
            t["greeting"],
            t["intro"],
            code,
            validity,
            f"{t['not_you']} {t['dont_share']}",
            f"— {t['signature']}",
            t["footer"],
        ]
    ) + "\n"

    e = html.escape
    font = (
        "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif"
    )
    mono = "'SFMono-Regular',Menlo,Consolas,'Liberation Mono','Courier New',monospace"
    p = f"margin:0 0 16px;font-family:{font};font-size:15px;line-height:22px;color:#2C2C2A;"
    small = f"margin:0;font-family:{font};font-size:12px;line-height:18px;color:#888780;"

    html_body = f"""<!DOCTYPE html>
<html lang="{lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>{e(t["subject"])}</title>
</head>
<body style="margin:0;padding:0;background-color:#F5F4F0;color-scheme:light;">
<div style="display:none;mso-hide:all;max-height:0;overflow:hidden;opacity:0;">{e(validity)}{"&zwnj;&nbsp;" * 30}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#F5F4F0;">
<tr><td align="center" style="padding:32px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:480px;background-color:#FFFFFF;border-radius:16px;">
<tr><td style="padding:28px 28px 8px;font-family:{font};font-size:20px;font-weight:700;color:#534AB7;">Litopys</td></tr>
<tr><td style="padding:8px 28px 0;">
<p style="{p}font-weight:700;color:#26215C;">{e(t["greeting"])}</p>
<p style="{p}">{e(t["intro"])}</p>
</td></tr>
<tr><td align="center" style="padding:0 28px 16px;">
<div style="display:inline-block;padding:14px 12px 14px 20px;background-color:#F5F4F0;border-radius:12px;font-family:{mono};font-size:34px;line-height:40px;font-weight:700;letter-spacing:8px;color:#26215C;">{e(code)}</div>
</td></tr>
<tr><td style="padding:8px 28px 8px;">
<p style="{p}">{e(validity)}</p>
<p style="{p}">{e(t["not_you"])} {e(t["dont_share"])}</p>
<p style="{p}margin-bottom:24px;">— {e(t["signature"])}</p>
</td></tr>
<tr><td style="padding:16px 28px 24px;border-top:1px solid #ECEBE6;">
<p style="{small}">{e(t["footer"])}</p>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>
"""
    return RenderedEmail(subject=t["subject"], html=html_body, text=text)
