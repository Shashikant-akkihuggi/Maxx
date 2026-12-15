"""Grounded, zero-hallucination Kannada and Hindi response builder for MAX AI.

Tiny 1.5B base models hallucinate words and invent fake tasks when generating Kannada
or Hindi from scratch. These builders format real Firestore records, focus metrics,
real overdue/priority coaching, and verified MAX facts into crisp spoken Kannada/Hindi
while keeping proper nouns (MAX, task titles, goal titles, dates) exact.
"""

from __future__ import annotations

from typing import Any

from analysis.multilingual import SupportedLang, normalize_multilingual_for_routing


def _pending_tasks(snapshot: dict[str, Any]) -> list[dict[str, Any]]:
    return [t for t in (snapshot.get("tasks") or []) if t.get("status") != "completed"]


def _format_task_brief(task: dict[str, Any], lang: SupportedLang) -> str:
    title = str(task.get("title") or "").strip() or "Untitled task"
    due = task.get("dueDate")
    prio = str(task.get("priority") or "medium").lower()
    if lang == "kn":
        due_part = f", ಕೊನೆಯ ದಿನಾಂಕ {due}" if due else ""
        return f"**{title}** (ಆದ್ಯತೆ: {prio}{due_part})"
    if lang == "hi":
        due_part = f", अंतिम तिथि {due}" if due else ""
        return f"**{title}** (प्राथमिकता: {prio}{due_part})"
    due_part = f", due {due}" if due else ""
    return f"**{title}** ({prio}{due_part})"


def build_grounded_indic_response(
    *,
    intent: str,
    user_prompt: str,
    snapshot: dict[str, Any],
    observed: dict[str, Any],
    today_iso: str,
    lang: SupportedLang,
    interaction_mode: str = "text",
) -> dict[str, Any] | None:
    """
    Build a factual Kannada (`kn`) or Hindi (`hi`) response strictly from real workspace
    records and verified MAX product knowledge. Returns None only for open smalltalk.
    """
    if lang not in ("kn", "hi"):
        return None

    _ = interaction_mode  # Available for natural concise voice phrasing extensions

    routed = normalize_multilingual_for_routing(user_prompt).lower()
    tasks = _pending_tasks(snapshot)
    goals = list(snapshot.get("goals") or [])
    habits = list(snapshot.get("habits") or [])
    events = list(snapshot.get("calendarEvents") or [])

    if intent == "max_product_question":
        if lang == "kn":
            return {
                "aiGuidance": (
                    "**MAX 2.0** ಒಂದು AI ಉತ್ಪಾದಕತಾ ವರ್ಕ್‌ಸ್ಪೇಸ್ ಆಗಿದೆ. "
                    "ಇದರಲ್ಲಿ Tasks, Goals, Habits, Focus Sessions, Calendar ಮತ್ತು Productivity Analytics ಮಾಡ್ಯೂಲ್‌ಗಳಿವೆ. "
                    "MAX AI ಸಂಪೂರ್ಣವಾಗಿ ಸ್ಥಳೀಯವಾಗಿ (Ollama + Whisper + Mithi TTS) ಕಾರ್ಯನಿರ್ವಹಿಸುತ್ತದೆ. "
                    "ಇದನ್ನು **Shashikant Shrishail Akkihuggi** ರಚಿಸಿದ್ದಾರೆ."
                ),
                "suggestedPriorities": [],
            }
        return {
            "aiGuidance": (
                "**MAX 2.0** एक AI-संचालित उत्पादकता वर्कस्पेस है। "
                "इसमें Tasks, Goals, Habits, Focus Sessions, Calendar और Productivity Analytics मॉड्यूल शामिल हैं। "
                "MAX AI पूरी तरह लोकल (Ollama + Whisper + Mithi TTS) पर चलता है। "
                "इसे **Shashikant Shrishail Akkihuggi** ने बनाया है।"
            ),
            "suggestedPriorities": [],
        }

    if intent == "focus_question":
        daily = int(observed.get("dailyFocusMinutes") or 0)
        weekly = int(observed.get("weeklyFocusMinutes") or 0)
        sessions = int(observed.get("completedFocusSessions") or 0)
        if lang == "kn":
            return {
                "aiGuidance": (
                    f"ಇಂದು ({today_iso}) ನೀವು **{daily} ನಿಮಿಷ** ಮತ್ತು ಈ ವಾರ **{weekly} ನಿಮಿಷ** "
                    f"ಫೋಕಸ್ ಮಾಡಿದ್ದೀರಿ (ಒಟ್ಟು ಪೂರ್ಣಗೊಂಡ ಸೆಷನ್‌ಗಳು: {sessions})."
                ),
                "suggestedPriorities": [],
            }
        return {
            "aiGuidance": (
                f"आज ({today_iso}) आपने **{daily} मिनट** और इस सप्ताह **{weekly} मिनट** "
                f"फोकस किया है (कुल पूर्ण सत्र: {sessions})।"
            ),
            "suggestedPriorities": [],
        }

    if intent == "workspace_data_question":
        overdue_titles = list(observed.get("overdueTaskTitles") or [])
        due_today_titles = list(observed.get("dueTodayTaskTitles") or [])
        pending_count = int(observed.get("pendingTasks") or 0)

        if "goal" in routed and "task" not in routed:
            active_goals = [g for g in goals if g.get("status") != "completed"]
            if not active_goals:
                msg = (
                    "ನಿಮ್ಮ ವರ್ಕ್‌ಸ್ಪೇಸ್‌ನಲ್ಲಿ ಸದ್ಯ ಯಾವುದೇ ಸಕ್ರಿಯ ಗುರಿಗಳಿಲ್ಲ."
                    if lang == "kn"
                    else "आपके वर्कस्पेस में अभी कोई सक्रिय लक्ष्य नहीं है।"
                )
                return {"aiGuidance": msg, "suggestedPriorities": []}
            items = [f"- **{g.get('title')}** ({g.get('progressPercent', 0)}%)" for g in active_goals[:5]]
            header = (
                f"ನಿಮ್ಮಲ್ಲಿ {len(active_goals)} ಸಕ್ರಿಯ ಗುರಿಗಳಿವೆ:\n"
                if lang == "kn"
                else f"आपके पास {len(active_goals)} सक्रिय लक्ष्य हैं:\n"
            )
            return {"aiGuidance": header + "\n".join(items), "suggestedPriorities": []}

        if "habit" in routed and "task" not in routed:
            active_habits = [h for h in habits if h.get("status") == "active"]
            if not active_habits:
                msg = (
                    "ನಿಮ್ಮ ವರ್ಕ್‌ಸ್ಪೇಸ್‌ನಲ್ಲಿ ಸದ್ಯ ಯಾವುದೇ ಸಕ್ರಿಯ ಅಭ್ಯಾಸಗಳಿಲ್ಲ."
                    if lang == "kn"
                    else "आपके वर्कस्पेस में अभी कोई सक्रिय आदत नहीं है।"
                )
                return {"aiGuidance": msg, "suggestedPriorities": []}
            items = [
                f"- **{h.get('title')}** (streak: {h.get('currentStreak', 0)})"
                for h in active_habits[:5]
            ]
            header = (
                f"ನಿಮ್ಮ {len(active_habits)} ಸಕ್ರಿಯ ಅಭ್ಯಾಸಗಳು:\n"
                if lang == "kn"
                else f"आपकी {len(active_habits)} सक्रिय आदतें:\n"
            )
            return {"aiGuidance": header + "\n".join(items), "suggestedPriorities": []}

        if "calendar" in routed or "event" in routed:
            upcoming = [e for e in events if str(e.get("date") or "") >= today_iso]
            if not upcoming:
                msg = (
                    "ಮುಂಬರುವ ಯಾವುದೇ ಕ್ಯಾಲೆಂಡರ್ ಈವೆಂಟ್‌ಗಳಿಲ್ಲ."
                    if lang == "kn"
                    else "आगामी कोई कैलेंडर इवेंट नहीं है।"
                )
                return {"aiGuidance": msg, "suggestedPriorities": []}
            items = [f"- **{e.get('title')}** ({e.get('date')})" for e in upcoming[:5]]
            header = (
                "ಮುಂಬರುವ ಕ್ಯಾಲೆಂಡರ್ ಈವೆಂಟ್‌ಗಳು:\n"
                if lang == "kn"
                else "आगामी कैलेंडर इवेंट्स:\n"
            )
            return {"aiGuidance": header + "\n".join(items), "suggestedPriorities": []}

        # Default workspace data query focuses cleanly on actual tasks + overdue status
        if "overdue" in routed:
            if not overdue_titles:
                msg = (
                    "ನಿಮ್ಮಲ್ಲಿ ಯಾವುದೇ ಬಾಕಿ ಮೀರಿದ (overdue) ಟಾಸ್ಕ್‌ಗಳಿಲ್ಲ."
                    if lang == "kn"
                    else "आपके पास कोई ओवरड्यू टास्क नहीं है।"
                )
                return {"aiGuidance": msg, "suggestedPriorities": []}
            items = [f"- **{title}**" for title in overdue_titles[:5]]
            header = (
                f"ನಿಮ್ಮಲ್ಲಿ {len(overdue_titles)} ಬಾಕಿ ಮೀರಿದ ಟಾಸ್ಕ್‌ಗಳಿವೆ:\n"
                if lang == "kn"
                else f"आपके पास {len(overdue_titles)} ओवरड्यू टास्क हैं:\n"
            )
            return {"aiGuidance": header + "\n".join(items), "suggestedPriorities": []}

        if pending_count == 0:
            msg = (
                "ನಿಮ್ಮಲ್ಲಿ ಸದ್ಯ ಯಾವುದೇ ಬಾಕಿ ಟಾಸ್ಕ್‌ಗಳಿಲ್ಲ. ಎಲ್ಲಾ ಟಾಸ್ಕ್‌ಗಳು ಪೂರ್ಣಗೊಂಡಿವೆ."
                if lang == "kn"
                else "आपके पास अभी कोई पेंडिंग टास्क नहीं है।"
            )
            return {"aiGuidance": msg, "suggestedPriorities": []}

        sorted_tasks = sorted(
            tasks,
            key=lambda t: (
                0 if (t.get("dueDate") and str(t["dueDate"]) < today_iso) else (1 if t.get("dueDate") == today_iso else 2),
                {"urgent": 0, "high": 1, "medium": 2, "low": 3}.get(str(t.get("priority", "medium")).lower(), 2),
            ),
        )
        if interaction_mode == "voice":
            top_names = ", ".join(str(t.get("title") or "Task") for t in sorted_tasks[:3])
            if lang == "kn":
                msg = f"ನಿಮ್ಮಲ್ಲಿ {pending_count} ಬಾಕಿ ಟಾಸ್ಕ್‌ಗಳಿವೆ: {top_names}."
                if overdue_titles:
                    msg += f" ಮೊದಲು ಓವರ್‌ಡ್ಯೂ ಟಾಸ್ಕ್ {overdue_titles[0]} ಮುಗಿಸುವುದು ಉತ್ತಮ."
                return {"aiGuidance": msg, "suggestedPriorities": []}
            msg = f"आपके पास {pending_count} पेंडिंग टास्क हैं: {top_names}।"
            if overdue_titles:
                msg += f" पहले ओवरड्यू टास्क {overdue_titles[0]} पूरा कर लें।"
            return {"aiGuidance": msg, "suggestedPriorities": []}

        lines = [f"{idx}. {_format_task_brief(t, lang)}" for idx, t in enumerate(sorted_tasks[:5], start=1)]
        if lang == "kn":
            intro = f"ನಿಮ್ಮಲ್ಲಿ ಒಟ್ಟು **{pending_count}** ಬಾಕಿ ಟಾಸ್ಕ್‌ಗಳಿವೆ"
            if overdue_titles:
                intro += f" (ಅದರಲ್ಲಿ {len(overdue_titles)} ಓವರ್‌ಡ್ಯೂ"
                intro += f", {len(due_today_titles)} ಇವತ್ತಿಗೆ)" if due_today_titles else ")"
            elif due_today_titles:
                intro += f" (ಇವತ್ತಿಗೆ {len(due_today_titles)})"
            return {"aiGuidance": f"{intro}:\n" + "\n".join(lines), "suggestedPriorities": []}

        intro = f"आपके पास कुल **{pending_count}** पेंडिंग टास्क हैं"
        if overdue_titles:
            intro += f" (जिनमें {len(overdue_titles)} ओवरड्यू"
            intro += f", {len(due_today_titles)} आज के लिए हैं)" if due_today_titles else " हैं)"
        elif due_today_titles:
            intro += f" (आज के लिए {len(due_today_titles)})"
        return {"aiGuidance": f"{intro}:\n" + "\n".join(lines), "suggestedPriorities": []}

    if intent == "productivity_recommendation":
        priorities: list[str] = []
        overdue = [t for t in tasks if t.get("dueDate") and str(t["dueDate"]) < today_iso]
        due_today = [t for t in tasks if t.get("dueDate") == today_iso]
        high_other = [
            t for t in tasks
            if t not in overdue and t not in due_today and str(t.get("priority", "")).lower() in ("urgent", "high")
        ]
        pending_habits = [h for h in habits if h.get("status") == "active" and not h.get("completedToday")]

        ranked = overdue + due_today + high_other + [t for t in tasks if t not in overdue and t not in due_today and t not in high_other]
        for t in ranked[:3]:
            priorities.append(str(t.get("title") or "Task"))

        if not ranked and not pending_habits:
            msg = (
                "ನಿಮ್ಮ ವರ್ಕ್‌ಸ್ಪೇಸ್‌ನಲ್ಲಿ ಸದ್ಯ ಬಾಕಿ ಇರುವ ಟಾಸ್ಕ್‌ಗಳಿಲ್ಲ. ಇಂದು ನಿಮ್ಮ ಗುರಿಗಳಿಗಾಗಿ ಒಂದು ಫೋಕಸ್ ಸೆಷನ್ ಯೋಜಿಸಬಹುದು."
                if lang == "kn"
                else "आपके वर्कस्पेस में अभी कोई पेंडिंग टास्क नहीं है। आप आज अपने लक्ष्यों के लिए एक फोकस सत्र शुरू कर सकते हैं।"
            )
            return {"aiGuidance": msg, "suggestedPriorities": []}

        if interaction_mode == "voice":
            if lang == "kn":
                if overdue:
                    return {
                        "aiGuidance": f"ಮೊದಲು ಓವರ್‌ಡ್ಯೂ ಟಾಸ್ಕ್ {overdue[0].get('title')} ಮುಗಿಸಿ, ನಂತರ {due_today[0].get('title') if due_today else 'ಇಂದಿನ ಕೆಲಸಗಳು'} ಕೈಗೆತ್ತಿಕೊಳ್ಳಿ.",
                        "suggestedPriorities": priorities,
                    }
                if due_today:
                    return {
                        "aiGuidance": f"ಇಂದು {due_today[0].get('title')} ಮೇಲೆ ಗಮನಹರಿಸುವುದು ಉತ್ತಮ.",
                        "suggestedPriorities": priorities,
                    }
            else:
                if overdue:
                    second = due_today[0].get("title") if due_today else "आज के बाकी काम"
                    return {
                        "aiGuidance": f"पहले ओवरड्यू टास्क {overdue[0].get('title')} पूरा करें, फिर {second} पर ध्यान दें।",
                        "suggestedPriorities": priorities,
                    }
                if due_today:
                    return {
                        "aiGuidance": f"आज पहले {due_today[0].get('title')} पर ध्यान दें।",
                        "suggestedPriorities": priorities,
                    }

        if lang == "kn":
            parts = [f"ನಿಮ್ಮ ಇಂದಿನ ({today_iso}) ನೈಜ ವರ್ಕ್‌ಸ್ಪೇಸ್ ಸ್ಥಿತಿಯ ಆಧಾರದ ಮೇಲೆ ಸಲಹೆಗಳು:"]
            if overdue:
                parts.append(f"- ಮೊದಲು ಓವರ್‌ಡ್ಯೂ ಟಾಸ್ಕ್ ಪೂರ್ಣಗೊಳಿಸಿ: **{overdue[0].get('title')}** (ಕೊನೆಯ ದಿನಾಂಕ: {overdue[0].get('dueDate')}).")
            if due_today:
                parts.append(f"- ಇಂದಿನ ಟಾಸ್ಕ್ ಮೇಲೆ ಗಮನಹರಿಸಿ: **{due_today[0].get('title')}**.")
            elif high_other:
                parts.append(f"- ಹೆಚ್ಚಿನ ಆದ್ಯತೆಯ ಟಾಸ್ಕ್ ಕೈಗೆತ್ತಿಕೊಳ್ಳಿ: **{high_other[0].get('title')}**.")
            if pending_habits:
                parts.append(f"- ಇಂದಿನ ಅಭ್ಯಾಸ ಪೂರ್ಣಗೊಳಿಸಿ: **{pending_habits[0].get('title')}** (ಸ್ಟ್ರೀಕ್ ಉಳಿಸಿಕೊಳ್ಳಿ).")
            return {"aiGuidance": "\n".join(parts), "suggestedPriorities": priorities}

        parts = [f"आपके आज ({today_iso}) के वास्तविक वर्कस्पेस रिकॉर्ड के आधार पर सुझाव:"]
        if overdue:
            parts.append(f"- सबसे पहले ओवरड्यू टास्क पूरा करें: **{overdue[0].get('title')}** (तिथि: {overdue[0].get('dueDate')})।")
        if due_today:
            parts.append(f"- आज के टास्क पर ध्यान दें: **{due_today[0].get('title')}**।")
        elif high_other:
            parts.append(f"- उच्च प्राथमिकता वाला टास्क पूरा करें: **{high_other[0].get('title')}**।")
        if pending_habits:
            parts.append(f"- आज की आदत पूरी करें: **{pending_habits[0].get('title')}**।")
        return {"aiGuidance": "\n".join(parts), "suggestedPriorities": priorities}

    if intent == "ambiguous_or_unsupported":
        msg = (
            "ಈ ವಿನಂತಿ ನನಗೆ ಸ್ಪಷ್ಟವಾಗಿಲ್ಲ ಅಥವಾ ಇದು MAX ನ ಪ್ರಸ್ತುತ ವರ್ಕ್‌ಸ್ಪೇಸ್ ಸಾಮರ್ಥ್ಯದಿಂದ ಹೊರಗಿದೆ. "
            "ನಾನು Tasks, Goals, Habits, Focus Sessions ಮತ್ತು Calendar ನಿರ್ವಹಣೆಗೆ ಸಹಾಯ ಮಾಡಬಲ್ಲೆ."
            if lang == "kn"
            else "यह अनुरोध स्पष्ट नहीं है या MAX की वर्तमान क्षमताओं से बाहर है। "
            "मैं Tasks, Goals, Habits, Focus Sessions और Calendar को प्रबंधित करने में मदद कर सकता हूँ।"
        )
        return {"aiGuidance": msg, "suggestedPriorities": []}

    # Greeting / thank you deterministic fast path for general conversation
    lower_raw = user_prompt.strip().lower()
    if any(tok in lower_raw for tok in ("ಹಲೋ", "ನಮಸ್ಕಾರ", "ಹೇಗಿದ್ದೀಯ", "hello", "hi", "hey")):
        return {
            "aiGuidance": (
                "ನಮಸ್ಕಾರ! ನಾನು MAX AI. ಇಂದು ನಿಮ್ಮ Tasks, Goals, Habits ಅಥವಾ Calendar ನಲ್ಲಿ ಹೇಗೆ ಸಹಾಯ ಮಾಡಲಿ?"
                if lang == "kn"
                else "नमस्ते! मैं MAX AI हूँ। आज मैं आपके Tasks, Goals, Habits या Calendar में कैसे मदद करूँ?"
            ),
            "suggestedPriorities": [],
        }
    if any(tok in lower_raw for tok in ("ಧನ್ಯವಾದ", "ಥ್ಯಾಂಕ್ಸ್", "thank", "धन्यवाद", "शुक्रिया")):
        return {
            "aiGuidance": (
                "ಧನ್ಯವಾದಗಳು! ಮತ್ತೆ ಏನಾದರೂ ಸಹಾಯ ಬೇಕಾದರೆ ತಿಳಿಸಿ."
                if lang == "kn"
                else "आपका स्वागत है! अगर कोई और मदद चाहिए तो बताइए।"
            ),
            "suggestedPriorities": [],
        }

    return None

