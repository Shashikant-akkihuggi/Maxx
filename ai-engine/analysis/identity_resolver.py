"""Deterministic identity classification & response builder for MAX AI."""

from __future__ import annotations

import re
from typing import Any

from analysis.multilingual import SupportedLang, normalize_multilingual_for_routing

USER_IDENTITY_RE = re.compile(
    r"\b(what(?:'s|\s+is)\s+my\s+(?:full\s+)?(?:name|email|identity|profile)|"
    r"who\s+am\s+i(?:\s+signed\s+in\s+as|\s+logged\s+in\s+as)?|"
    r"tell\s+me\s+my\s+(?:name|email|profile)|"
    r"do\s+you\s+know\s+(?:my\s+name|who\s+i\s+am)|"
    r"which\s+account\s+am\s+i\s+(?:using|signed\s+in\s+as|logged\s+in\s+as)|"
    r"who\s+is\s+(?:currently\s+)?(?:signed|logged)\s+in)\b",
    re.IGNORECASE,
)

ASSISTANT_IDENTITY_RE = re.compile(
    r"\b(what(?:'s|\s+is)\s+your\s+name|"
    r"who\s+are\s+you|"
    r"what\s+are\s+you|"
    r"tell\s+me\s+(?:who\s+you\s+are|your\s+name)|"
    r"introduce\s+yourself|"
    r"identify\s+yourself|"
    r"are\s+you\s+(?:max|max\s+ai|human|an\s+ai|a\s+bot|the\s+developer))\b",
    re.IGNORECASE,
)

DEVELOPER_IDENTITY_RE = re.compile(
    r"\b(who\s+(?:made|built|created|developed|founded|owns|designed)\s+"
    r"(?:max(?:\s*2\.0)?|you|this\s+(?:app|application|workspace|system|project|assistant))|"
    r"who\s+is\s+(?:behind\s+max(?:\s*2\.0)?|your\s+(?:creator|developer|maker|founder|author)|"
    r"the\s+(?:creator|developer|founder)\s+of\s+max(?:\s*2\.0)?)|"
    r"tell\s+me\s+about\s+(?:your\s+(?:creator|developer|founder)|max'?s?\s+(?:creator|developer|founder)))\b",
    re.IGNORECASE,
)


def is_identity_question(prompt: str) -> bool:
    """Return True if the prompt asks about user, assistant, or developer identity."""
    text = prompt.strip()
    if not text:
        return False
    norm = normalize_multilingual_for_routing(text)
    return any(
        USER_IDENTITY_RE.search(candidate)
        or ASSISTANT_IDENTITY_RE.search(candidate)
        or DEVELOPER_IDENTITY_RE.search(candidate)
        for candidate in (text, norm)
    )


def resolve_identity_response(
    prompt: str,
    user_context: dict[str, Any] | None = None,
    response_language: SupportedLang = "en",
) -> dict[str, Any]:
    """
    Deterministically answer user, assistant, and developer identity questions
    without relying on LLM guessing or conflating the three identities.
    """
    text = prompt.strip()
    norm = normalize_multilingual_for_routing(text)
    asks_user = bool(USER_IDENTITY_RE.search(text) or USER_IDENTITY_RE.search(norm))
    asks_assistant = bool(ASSISTANT_IDENTITY_RE.search(text) or ASSISTANT_IDENTITY_RE.search(norm))
    asks_developer = bool(DEVELOPER_IDENTITY_RE.search(text) or DEVELOPER_IDENTITY_RE.search(norm))

    ctx = user_context or {}
    raw_name = ctx.get("displayName")
    display_name = raw_name.strip() if isinstance(raw_name, str) and raw_name.strip() else None
    raw_email = ctx.get("email")
    email = raw_email.strip() if isinstance(raw_email, str) and raw_email.strip() else None

    parts: list[str] = []
    needs_profile_config = False

    if asks_user:
        if display_name:
            if response_language == "kn":
                parts.append(f"ನಿಮ್ಮ ಸೈನ್-ಇನ್ ಹೆಸರು **{display_name}**" + (f" ({email})." if email else "."))
            elif response_language == "hi":
                parts.append(f"आपका साइन-इन नाम **{display_name}**" + (f" ({email}) है।" if email else " है।"))
            elif "email" in text.lower() and email:
                parts.append(f"Your signed-in name is **{display_name}** and your email is **{email}**.")
            elif re.search(r"\bwho\s+am\s+i\b", norm, re.IGNORECASE) and email:
                parts.append(f"You are **{display_name}** ({email}), currently signed in to MAX 2.0.")
            else:
                parts.append(f"Your name is **{display_name}**.")
        else:
            needs_profile_config = True
            if response_language == "kn":
                parts.append(
                    "ನಿಮ್ಮ ಪ್ರೊಫೈಲ್ ಹೆಸರು ಇನ್ನೂ ಸೆಟ್ ಆಗಿಲ್ಲ. ದಯವಿಟ್ಟು ನಿಮ್ಮ ಪ್ರೊಫೈಲ್ ಸೆಟ್ಟಿಂಗ್‌ಗಳಲ್ಲಿ ಹೆಸರನ್ನು ಸೇರಿಸಿ."
                )
            elif response_language == "hi":
                parts.append(
                    "आपका प्रोफ़ाइल नाम अभी सेट नहीं है। कृपया अपनी प्रोफ़ाइल में अपना नाम अपडेट करें।"
                )
            elif email:
                parts.append(
                    f"Your display name is not available in your profile yet (signed-in email: **{email}**). "
                    "Please configure your profile display name so I can address you by name."
                )
            else:
                parts.append(
                    "Your profile display name is not set yet. Please configure your profile "
                    "in MAX so I can identify you by name."
                )

    if asks_assistant:
        if response_language == "kn":
            parts.append("ನಾನು **MAX AI**, **MAX 2.0** ನಲ್ಲಿರುವ ನಿಮ್ಮ AI ಉತ್ಪಾದಕತಾ ಸಹಾಯಕ.")
        elif response_language == "hi":
            parts.append("मैं **MAX AI** हूँ, **MAX 2.0** में आपका AI उत्पादकता सहायक।")
        elif re.search(r"\bare\s+you\s+the\s+developer\b", text, re.IGNORECASE):
            parts.append(
                "No — I am **MAX AI**, your AI Productivity Assistant in **MAX 2.0**. "
                "MAX 2.0 was created and developed by **Shashikant Shrishail Akkihuggi**."
            )
        else:
            parts.append(
                "I am **MAX AI**, your **AI Productivity Assistant** inside **MAX 2.0**."
            )

    if asks_developer:
        if response_language == "kn":
            parts.append(
                "**MAX 2.0** ಮತ್ತು **MAX AI** ಅನ್ನು **Shashikant Shrishail Akkihuggi** ಅವರು ರಚಿಸಿ ಅಭಿವೃದ್ಧಿಪಡಿಸಿದ್ದಾರೆ."
            )
        elif response_language == "hi":
            parts.append(
                "**MAX 2.0** और **MAX AI** को **Shashikant Shrishail Akkihuggi** ने बनाया और विकसित किया है।"
            )
        else:
            parts.append(
                "**MAX 2.0** (and **MAX AI**) was created and developed by **Shashikant Shrishail Akkihuggi**, "
                "a Computer Science engineering student interested in Artificial Intelligence, software development, "
                "automation, and productivity technology."
            )

    if not parts:
        # Defensive fallback if called directly with an unclassified identity prompt
        parts.append(
            "I am **MAX AI**, the AI Productivity Assistant in **MAX 2.0**, created by "
            "**Shashikant Shrishail Akkihuggi**."
        )

    answer = "\n\n".join(parts)
    if needs_profile_config and not asks_assistant and not asks_developer:
        return {
            "status": "needs_clarification",
            "aiGuidance": answer,
            "clarificationQuestion": answer,
        }

    return {
        "status": "ok",
        "aiGuidance": answer,
        "clarificationQuestion": None,
    }

