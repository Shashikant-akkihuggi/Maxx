"""Conversational speech text formatter and sentence-boundary chunker for low-latency TTS."""

from __future__ import annotations

import datetime
import re

_ROBOTIC_OPENERS_RE = re.compile(
    r"^(?:"
    r"certainly[,!.]?\s+|"
    r"of\s+course[,!.]?\s+|"
    r"sure\s+thing[,!.]?\s+|"
    r"absolutely[,!.]?\s+|"
    r"definitely[,!.]?\s+|"
    r"as\s+an\s+ai(?:\s+assistant)?[,!.]?\s+|"
    r"as\s+max\s+ai[,!.]?\s+|"
    r"i\s+(?:can|would\s+be\s+happy\s+to|will\s+now\s+(?:proceed\s+to)?)\s+|"
    r"here\s+(?:is|are)\s+(?:a\s+summary\s+of\s+|the\s+information\s+(?:you\s+requested|about)\s*:?\s*)|"
    r"based\s+on\s+(?:the\s+provided\s+|your\s+observed\s+)workspace\s+records[,:]?\s+"
    r")",
    re.IGNORECASE,
)

_METRIC_PHRASE_RE = re.compile(
    r"\byour\s+productivity\s+metrics\s+indicate\s+(?:that\s+)?you\s+have\b",
    re.IGNORECASE,
)

_PIPE_TASK_RE = re.compile(
    r"(?:Title:\s*)?([^|\n]+?)\s*\|\s*Status:\s*[^|\n]+?\s*\|\s*Priority:\s*([^|\n]+?)\s*\|\s*Due:\s*([^|\n]+?)(?:\s*\|\s*Category:\s*[^|\n]+)?",
    re.IGNORECASE,
)

_ISO_SPOKEN_DATE_RE = re.compile(r"\b(\d{4})-(\d{2})-(\d{2})\b")


def _humanize_iso_date(match: re.Match[str]) -> str:
    try:
        dt = datetime.date(int(match.group(1)), int(match.group(2)), int(match.group(3)))
        return dt.strftime("%B ") + str(dt.day) + f", {dt.year}"
    except ValueError:
        return match.group(0)

# Abbreviations / dotted tokens that should NOT trigger sentence splitting.
_ABBREV_END_RE = re.compile(
    r"(?:\b(?:Dr|Mr|Mrs|Ms|Prof|Sr|Jr|St|vs|etc|e\.g|i\.e|No|v\d+))\.$",
    re.IGNORECASE,
)

_MIN_EMIT_CHARS = 24
_SOFT_CLAUSE_SPLIT_CHARS = 120


def format_for_conversational_speech(text: str, lang: str = "en") -> str:
    """
    Convert Markdown or stiff assistant text into crisp, natural spoken prose.
    Preserves exact task titles, dates, numbers, and entity names without SSML.
    """
    cleaned = text.strip()
    if not cleaned:
        return ""

    # Drop fenced code blocks & inline links first
    cleaned = re.sub(r"```[\s\S]*?```", " ", cleaned)
    cleaned = re.sub(r"`([^`]+)`", r"\1", cleaned)
    cleaned = re.sub(r"\[([^\]]+)\]\((https?://[^\s)]+)\)", r"\1", cleaned)
    cleaned = re.sub(r"https?://\S+", "", cleaned)

    # Convert structured workspace record pipe rows into natural spoken phrasing
    def _pipe_repl(m: re.Match[str]) -> str:
        title = m.group(1).strip()
        prio = m.group(2).strip()
        due = m.group(3).strip()
        if due.lower() == "none":
            return f"{title}, {prio} priority."
        return f"{title}, {prio} priority, due {due}."

    cleaned = _PIPE_TASK_RE.sub(_pipe_repl, cleaned)

    # Strip Markdown headings, bullets, numbered markers, and emphasis symbols
    lines_out: list[str] = []
    for raw_line in cleaned.splitlines():
        line = raw_line.strip()
        if not line:
            continue
        if line.startswith("- PRIORITY:"):
            continue
        line = re.sub(r"^#{1,6}\s+", "", line)
        line = re.sub(r"^(?:[-*•]|\d+[.)])\s+", "", line)
        line = line.replace("**", "").replace("__", "").replace("~~", "")
        line = re.sub(r"[|_~]+", " ", line)
        line = re.sub(r"\s+", " ", line).strip()
        if not line:
            continue
        if line[-1] not in ".!?।,:;":
            line = f"{line}."
        lines_out.append(line)

    joined = " ".join(lines_out).strip()
    joined = re.sub(r"\s+", " ", joined)

    if lang == "en":
        joined = _ISO_SPOKEN_DATE_RE.sub(_humanize_iso_date, joined)
        joined = _ROBOTIC_OPENERS_RE.sub("", joined).strip()
        joined = _METRIC_PHRASE_RE.sub("You have", joined)
        # Clean common stiff transitions while keeping facts exact
        joined = re.sub(r"\bIn order to\b", "To", joined)
        joined = re.sub(r"\bIt is recommended that you\b", "I'd recommend you", joined, flags=re.IGNORECASE)
        if joined and joined[0].islower():
            joined = joined[0].upper() + joined[1:]

    # Trim extreme runaways so TTS never drones on past ~700 chars unless split
    if len(joined) > 750:
        cut = joined[:750].rsplit(" ", 1)[0].rstrip(" ,;:-")
        joined = f"{cut}."
    return joined


def split_speakable_sentences(
    buffer: str,
    *,
    flush: bool = False,
) -> tuple[list[str], str]:
    """
    Extract complete, natural speakable chunks from a streaming text buffer.
    Leaves incomplete trailing text in `remaining` unless `flush=True`.
    """
    ready: list[str] = []
    if not buffer:
        return ready, ""

    start = 0
    n = len(buffer)
    i = 0
    while i < n:
        ch = buffer[i]
        is_newline = ch == "\n"
        is_end_punct = ch in ".!?।"

        should_cut = False
        if is_newline:
            segment = buffer[start:i].strip()
            if len(segment) >= _MIN_EMIT_CHARS:
                should_cut = True
        elif is_end_punct:
            next_ch = buffer[i + 1] if i + 1 < n else ""
            # Only cut if followed by whitespace/newline (or end of buffer when flushing)
            at_boundary = next_ch in (" ", "\n", "\t") or (flush and i + 1 == n)
            if at_boundary:
                prefix = buffer[start : i + 1].strip()
                # Protect decimals (2.5), abbreviations (Dr., e.g., v2.0), and very short openers
                is_decimal = (
                    ch == "."
                    and i > 0
                    and buffer[i - 1].isdigit()
                    and i + 1 < n
                    and buffer[i + 1].isdigit()
                )
                is_abbrev = ch == "." and bool(_ABBREV_END_RE.search(prefix))
                if not is_decimal and not is_abbrev and len(prefix) >= _MIN_EMIT_CHARS:
                    should_cut = True
        elif ch in ",;:" and (i - start) >= _SOFT_CLAUSE_SPLIT_CHARS:
            next_ch = buffer[i + 1] if i + 1 < n else ""
            if next_ch == " ":
                should_cut = True

        if should_cut:
            piece = buffer[start : i + 1].strip()
            if piece:
                ready.append(piece)
            start = i + 1
            while start < n and buffer[start] in (" ", "\n", "\t"):
                start += 1
            i = start
            continue
        i += 1

    remaining = buffer[start:]
    if flush and remaining.strip():
        ready.append(remaining.strip())
        remaining = ""

    return ready, remaining

