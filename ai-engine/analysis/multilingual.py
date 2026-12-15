"""Multilingual (Kannada, Hindi, English + code-switching) helpers for MAX AI."""

from __future__ import annotations

import re
from typing import Literal

SupportedLang = Literal["en", "hi", "kn"]

_KANNADA_CHAR_RE = re.compile(r"[\u0C80-\u0CFF]")
_DEVANAGARI_CHAR_RE = re.compile(r"[\u0900-\u097F]")

_ROMANIZED_KANNADA_MARKERS = frozenset(
    {
        "nanna", "ninna", "ivattu", "indu", "nale", "kelasa", "maadu", "maadi",
        "torisu", "patthi", "heli", "helu", "guri", "abhyasa", "tere", "yavudu",
        "yavuvu", "baku", "baaki", "mugisu", "mugitu", "serisu", "alisu", "yaaru",
    }
)

_ROMANIZED_HINDI_MARKERS = frozenset(
    {
        "mera", "meri", "mere", "tumhara", "aapka", "aaj", "kal", "kaam",
        "banao", "banana", "jodo", "karo", "dikhao", "batao", "kholo",
        "khatam", "poora", "pura", "hatao", "lakshya", "aadat", "kaun", "kya",
    }
)

# Normalized token replacements strictly for deterministic intent/date/domain routing.
# Never feed the output directly to the user or overwrite extracted entity titles.
_SCRIPT_PHRASE_MAP: tuple[tuple[str, str], ...] = (
    # Kannada multi-word expressions (ordered longest-first)
    ("ಈ ತಿಂಗಳ ಕೊನೆಗೆ", " end of this month "),
    ("ಈ ತಿಂಗಳ ಕೊನೆ", " end of this month "),
    ("ತಿಂಗಳ ಕೊನೆ", " end of this month "),
    ("ನನ್ನ ಹೆಸರು ಏನು", " what is my name "),
    ("ನಿನ್ನ ಹೆಸರು ಏನು", " what is your name "),
    ("ನೀನು ಯಾರು", " who are you "),
    ("ಯಾರು ಮಾಡಿದ್ದು", " who created you "),
    ("ಯಾರು ನಿರ್ಮಿಸಿದ್ದು", " who built you "),
    ("ಫೋಕಸ್ ಸೆಷನ್", " focus session "),
    ("ಚೆಕ್ ಇನ್", " check in "),
    ("ಕಂಪ್ಲೀಟ್ ಮಾಡು", " complete "),
    ("ಪೂರ್ಣಗೊಳಿಸು", " complete "),
    ("ಪೂರ್ಣ ಮಾಡು", " complete "),
    ("ಮುಗಿದಿದೆ", " complete "),
    ("ಮುಗಿಸು", " complete "),
    ("ಡಿಲೀಟ್ ಮಾಡು", " delete "),
    ("ತೆಗೆದುಹಾಕು", " delete "),
    ("ಅಳಿಸು", " delete "),
    ("ಕ್ರಿಯೇಟ್ ಮಾಡು", " create "),
    ("ಆಡ್ ಮಾಡು", " add "),
    ("ರಚಿಸು", " create "),
    ("ಸೇರಿಸು", " add "),
    ("ಓಪನ್ ಮಾಡು", " open "),
    ("ತೆರೆ", " open "),
    ("ತೋರಿಸು", " show "),
    ("ಲಿಸ್ಟ್ ಮಾಡು", " list "),
    ("ಪಟ್ಟಿ ಮಾಡು", " list "),
    ("ಪ್ಲಾನ್ ಮಾಡು", " plan "),
    ("ಆರ್ಗನೈಜ್ ಮಾಡು", " organize "),
    ("ಟಾಸ್ಕ್ ಮಾಡು", " create task "),
    ("ಹೊಸ ಟಾಸ್ಕ್", " new task "),
    ("ಹೆಸರಿನ", " named "),
    ("ಎಂಬ", " named "),
    ("ಗಾಗಿ", " for "),
    # Kannada single tokens & Whisper phonetic transcriptions
    ("ಮ್ಯಾಕ್ಸ್", " max "),
    ("ನನ್ನ", " my "),
    ("ನಿನ್ನ", " your "),
    ("ಇವತ್ತಿಗೆ", " today "),
    ("ಇವತ್ತು", " today "),
    ("ಇಂದಿನ", " today "),
    ("ಇಂದು", " today "),
    ("ನಾಳೆಗೆ", " tomorrow "),
    ("ನಾಳೆ", " tomorrow "),
    ("ನಿನ್ನೆ", " yesterday "),
    ("ಟಾಸ್ಕ್ಸ್", " tasks "),
    ("ಟಾಸ್ಕ್", " task "),
    ("ಟಾಕ್ಸ್", " tasks "),
    ("ಕೆಲಸಗಳು", " tasks "),
    ("ಕೆಲಸವನ್ನು", " tasks "),
    ("ಕೆಲಸ", " task "),
    ("ಕಾರ್ಯ", " task "),
    ("ಗುರಿಗಳು", " goals "),
    ("ಗುರಿ", " goal "),
    ("ಗೋಲ್ಸ್", " goals "),
    ("ಗೋಲ್", " goal "),
    ("ಅಭ್ಯಾಸಗಳು", " habits "),
    ("ಅಭ್ಯಾಸ", " habit "),
    ("ಹ್ಯಾಬಿಟ್ಸ್", " habits "),
    ("ಹ್ಯಾಬಿಟ್", " habit "),
    ("ಕ್ಯಾಲೆಂಡರ್", " calendar "),
    ("ಶೆಡ್ಯೂಲ್", " schedule "),
    ("ವೇಳಾಪಟ್ಟಿ", " schedule "),
    ("ಫೋಕಸ್", " focus "),
    ("ಅನಾಲಿಟಿಕ್ಸ್", " analytics "),
    ("ಡ್ಯಾಶ್‌ಬೋರ್ಡ್", " dashboard "),
    ("ಡ್ಯಾಶ್ಬೋರ್ಡ್", " dashboard "),
    ("ಪೆಂಡಿಂಗ್", " pending "),
    ("ಬಾಕಿ", " pending "),
    ("ಮುಗಿದ", " completed "),
    ("ಲಿಸ್ಟ್", " list "),
    ("ಪಟ್ಟಿ", " list "),
    ("ಮಾಡು", " do "),
    ("ಮಾಡಿ", " do "),
    ("ಏನು", " what "),
    ("ಯಾವುದು", " which "),
    ("ಯಾವುವು", " which "),
    ("ಹೆಸರು", " name "),
    ("ಯಾರು", " who "),
    ("ಮತ್ತು", " and "),
    # Hindi multi-word expressions
    ("इस महीने के अंत तक", " end of this month "),
    ("इस महीने के अंत", " end of this month "),
    ("महीने के अंत", " end of this month "),
    ("मेरा नाम क्या है", " what is my name "),
    ("तुम्हारा नाम क्या है", " what is your name "),
    ("आपका नाम क्या है", " what is your name "),
    ("तुम कौन हो", " who are you "),
    ("किसने बनाया", " who created you "),
    ("फोकस सेशन", " focus session "),
    ("पूरा करो", " complete "),
    ("खत्म करो", " complete "),
    ("कंप्लीट करो", " complete "),
    ("डिलीट करो", " delete "),
    ("हटाओ", " delete "),
    ("प्लान करो", " plan "),
    ("ऑर्गनाइज़ करो", " organize "),
    ("लिस्ट करो", " list "),
    ("दिखाओ", " show "),
    ("बताओ", " tell "),
    ("खोलो", " open "),
    ("ओपन करो", " open "),
    ("बनाओ", " create "),
    ("जोड़ो", " add "),
    ("क्रिएट करो", " create "),
    ("ऐड करो", " add "),
    ("नाम का", " named "),
    ("के लिए", " for "),
    # Hindi single tokens & phonetic transcriptions
    ("मैक्स", " max "),
    ("मेरा", " my "),
    ("मेरी", " my "),
    ("मेरे", " my "),
    ("तुम्हारा", " your "),
    ("आज का", " today "),
    ("आज", " today "),
    ("कल", " tomorrow "),
    ("बीता कल", " yesterday "),
    ("टास्क्स", " tasks "),
    ("टास्क", " task "),
    ("काम", " task "),
    ("कार्य", " task "),
    ("लक्ष्य", " goal "),
    ("गोल्स", " goals "),
    ("गोल", " goal "),
    ("आदतें", " habits "),
    ("आदत", " habit "),
    ("हैबिट्स", " habits "),
    ("हैबिट", " habit "),
    ("कैलेंडर", " calendar "),
    ("शेड्यूल", " schedule "),
    ("सेड्यूल", " schedule "),
    ("फोकस", " focus "),
    ("एनालिटिक्स", " analytics "),
    ("डैशबोर्ड", " dashboard "),
    ("पेंडिंग", " pending "),
    ("बाकी", " pending "),
    ("अधूरे", " pending "),
    ("करो", " do "),
    ("क्या", " what "),
    ("कौन", " who "),
    ("नाम", " name "),
    ("और", " and "),
)

_ROMANIZED_TOKEN_MAP: dict[str, str] = {
    # Kannada Romanized
    "nanna": "my",
    "ninna": "your",
    "ivattu": "today",
    "indu": "today",
    "nale": "tomorrow",
    "ninne": "yesterday",
    "kelasa": "task",
    "guri": "goal",
    "abhyasa": "habit",
    "torisu": "show",
    "patthi": "list",
    "baaki": "pending",
    "baku": "pending",
    "mugisu": "complete",
    "mugitu": "complete",
    "serisu": "add",
    "alisu": "delete",
    "tere": "open",
    "yavudu": "which",
    "yavuvu": "which",
    "hesaru": "name",
    "yaaru": "who",
    # Hindi Romanized
    "mera": "my",
    "meri": "my",
    "mere": "my",
    "tumhara": "your",
    "aapka": "your",
    "aaj": "today",
    "kal": "tomorrow",
    "kaam": "task",
    "lakshya": "goal",
    "aadat": "habit",
    "dikhao": "show",
    "batao": "tell",
    "kholo": "open",
    "banao": "create",
    "banana": "create",
    "jodo": "add",
    "poora": "complete",
    "pura": "complete",
    "khatam": "complete",
    "hatao": "delete",
    "naam": "name",
    "kaun": "who",
    "kya": "what",
}


def detect_text_language(text: str) -> SupportedLang:
    """Detect whether text is primarily Kannada, Hindi, or English."""
    kn_count = len(_KANNADA_CHAR_RE.findall(text))
    hi_count = len(_DEVANAGARI_CHAR_RE.findall(text))
    if kn_count >= 2 and kn_count >= hi_count:
        return "kn"
    if hi_count >= 2:
        return "hi"
    words = set(re.findall(r"[a-z]+", text.lower()))
    if words & _ROMANIZED_KANNADA_MARKERS:
        return "kn"
    if words & _ROMANIZED_HINDI_MARKERS:
        return "hi"
    return "en"


def contains_multilingual_markers(text: str) -> bool:
    """Return True if text contains Indic scripts or Romanized Kannada/Hindi tokens."""
    if _KANNADA_CHAR_RE.search(text) or _DEVANAGARI_CHAR_RE.search(text):
        return True
    words = set(re.findall(r"[a-z]+", text.lower()))
    return bool(words & (_ROMANIZED_KANNADA_MARKERS | _ROMANIZED_HINDI_MARKERS))


def resolve_effective_response_language(
    prompt: str,
    *,
    input_language: str | None = None,
    response_language: str | None = None,
) -> SupportedLang:
    """Resolve response language honoring user settings without cross-talk."""
    if response_language in ("en", "hi", "kn"):
        return response_language  # type: ignore[return-value]
    if input_language in ("en", "hi", "kn"):
        # If text clearly uses another Indic script, prefer the actual text script.
        kn_count = len(_KANNADA_CHAR_RE.findall(prompt))
        hi_count = len(_DEVANAGARI_CHAR_RE.findall(prompt))
        if kn_count >= 2:
            return "kn"
        if hi_count >= 2:
            return "hi"
        return input_language  # type: ignore[return-value]
    return detect_text_language(prompt)


def normalize_multilingual_for_routing(text: str) -> str:
    """
    Produce an English-normalized shadow text strictly for intent, domain, and date matching.
    Handles Kannada/Devanagari phonetic variants and common Romanized code-switching
    while keeping English technical words intact.
    """
    normalized = text
    for src, dst in _SCRIPT_PHRASE_MAP:
        if src in normalized:
            normalized = normalized.replace(src, dst)

    tokens = normalized.split()
    mapped_tokens: list[str] = []
    for tok in tokens:
        stripped = tok.strip(".,!?;:\"'()")
        lower_tok = stripped.lower()
        if lower_tok in _ROMANIZED_TOKEN_MAP:
            mapped_tokens.append(_ROMANIZED_TOKEN_MAP[lower_tok])
        elif lower_tok in {"maadu", "maadi", "karo"}:
            # Generic 'do' trigger; helpful for pairing with 'organize' / 'plan' / 'list',
            # without blindly forcing 'create' when user only asked to list/organize.
            mapped_tokens.append("do")
        else:
            mapped_tokens.append(tok)

    result = re.sub(r"\s+", " ", " ".join(mapped_tokens)).strip()
    # Clean common Indic postpositions around create commands:
    # e.g. "my Cycling task create do" -> keep clear signal
    result = re.sub(r"\s+([.,!?])", r"\1", result)
    return result


def localized_uncertain_speech_clarification(
    transcript: str,
    lang: SupportedLang,
) -> str:
    if lang == "kn":
        return (
            f'ನಿಮ್ಮ ಧ್ವನಿ ಸಂದೇಶ ಸ್ಪಷ್ಟವಾಗಿರಲಿಲ್ಲ: "{transcript}". '
            "ದಯವಿಟ್ಟು ಮತ್ತೊಮ್ಮೆ ಸ್ಪಷ್ಟವಾಗಿ ಹೇಳಿ ಅಥವಾ ದೃಢೀಕರಿಸಿ — ಖಚಿತವಿಲ್ಲದೆ ನಾನು ಬದಲಾವಣೆ ಮಾಡುವುದಿಲ್ಲ."
        )
    if lang == "hi":
        return (
            f'आपकी आवाज़ पूरी तरह स्पष्ट नहीं थी: "{transcript}". '
            "कृपया इसे दोबारा स्पष्ट बोलें या लिखें — बिना पुष्टि के मैं कोई बदलाव नहीं करूँगा।"
        )
    return (
        f'I was not fully certain about what I heard ("{transcript}"). '
        "Please repeat or confirm before I modify anything in your workspace."
    )


def localized_navigation_summary(label: str, lang: SupportedLang) -> str:
    if lang == "kn":
        return f"{label} ತೆರೆಯಲಾಗುತ್ತಿದೆ..."
    if lang == "hi":
        return f"{label} खोल रहा हूँ..."
    return f"Opening {label}..."


def localized_fallback_confirmation(
    succeeded: list[dict],
    failed: list[dict],
    lang: SupportedLang,
) -> str:
    lines: list[str] = []
    if succeeded:
        header = (
            "ನಿಮ್ಮ ವರ್ಕ್‌ಸ್ಪೇಸ್‌ನಲ್ಲಿ ಪೂರ್ಣಗೊಂಡಿದೆ:"
            if lang == "kn"
            else ("आपके वर्कस्पेस में पूरा हो गया:" if lang == "hi" else "Completed in your workspace:")
        )
        lines.append(header)
        for item in succeeded:
            rid = f" (`id: {item['recordId']}`)" if item.get("recordId") else ""
            lines.append(f"- **{item.get('summary', item.get('tool'))}**{rid}")
    if failed:
        fail_header = (
            "ಕೆಲವು ಕ್ರಿಯೆಗಳು ವಿಫಲವಾಗಿವೆ:"
            if lang == "kn"
            else ("कुछ कार्य पूरे नहीं हो सके:" if lang == "hi" else "Could not complete the requested action:")
        )
        lines.append(fail_header)
        for item in failed:
            lines.append(
                f"- {item.get('summary', item.get('tool'))}: {item.get('error', 'Unknown error')}"
            )
    return "\n".join(lines) or (
        "ಯಾವುದೇ ಕ್ರಿಯೆಗಳನ್ನು ನಡೆಸಲಾಗಿಲ್ಲ."
        if lang == "kn"
        else ("कोई कार्य नहीं किया गया।" if lang == "hi" else "No actions were executed.")
    )
