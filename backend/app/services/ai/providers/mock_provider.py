"""Deterministic offline AI provider for automated tests and permitted local dev."""

import hashlib
import json
import re
import uuid

from app.schemas.ai import (
    MistakePatternAnalysis,
    OptionExplanation,
    QuestionExplanationAIOutput,
    StudyStrategyAIOutput,
    StudyStrategyTaskAIOutput,
    WeaknessAnalysisAIOutput,
    WeaknessRecommendation,
    WeakSubjectAnalysis,
    WeakTopicAnalysis,
)
from app.services.ai.providers.base import (
    AIProviderRequest,
    AIProviderResult,
    AIStudyStrategyProviderResult,
    AIWeaknessProviderResult,
)

OPTION_LABELS_BN: dict[str, str] = {
    "A": "ক",
    "B": "খ",
    "C": "গ",
    "D": "ঘ",
}


class MockAIProvider:
    """Deterministic mock provider implementing QuestionExplainerProvider."""

    def __init__(self, *, model: str = "mock-bcs-tutor") -> None:
        self._model = model

    @property
    def provider_name(self) -> str:
        return "mock"

    @property
    def model_name(self) -> str:
        return self._model

    def generate_question_explanation(
        self,
        request: AIProviderRequest,
    ) -> AIProviderResult:
        """Return a deterministic Bangla structured explanation without network calls."""
        ctx = request.context_summary
        subject_name = str(ctx.get("subject_name") or "সাধারণ বিষয়")
        topic_name = str(ctx.get("topic_name") or "সাধারণ টপিক")
        options: dict[str, str] = dict(ctx.get("options") or {})
        correct_answer = str(ctx.get("correct_answer") or "A").upper()
        selected_answer = ctx.get("selected_answer")
        is_correct = bool(ctx.get("is_selected_correct", False))
        static_explanation = ctx.get("static_explanation")

        correct_text = options.get(correct_answer, "")
        correct_bn = OPTION_LABELS_BN.get(correct_answer, correct_answer)

        if selected_answer is None:
            selected_feedback = (
                f"আপনি এই প্রশ্নে কোনো বিকল্প নির্বাচন না করে বাদ দিয়েছিলেন। "
                f"সঠিক উত্তর হলো {correct_bn} ({correct_text})।"
            )
        elif is_correct:
            selected_bn = OPTION_LABELS_BN.get(str(selected_answer), str(selected_answer))
            selected_feedback = (
                f"আপনার নির্বাচিত উত্তর {selected_bn} ({options.get(str(selected_answer), '')}) "
                f"সম্পূর্ণ সঠিক। কারণ এটি {topic_name} অধ্যায়ের মূল তথ্যের সাথে মিলে যায়।"
            )
        else:
            selected_bn = OPTION_LABELS_BN.get(str(selected_answer), str(selected_answer))
            selected_feedback = (
                f"আপনার নির্বাচিত উত্তর {selected_bn} ({options.get(str(selected_answer), '')}) সঠিক নয়। "
                f"প্রদত্ত প্রেক্ষাপটে সঠিক উত্তরটি হলো {correct_bn} ({correct_text})।"
            )

        option_explanations: list[OptionExplanation] = []
        for key in ("A", "B", "C", "D"):
            opt_text = options.get(key)
            if not opt_text:
                continue
            key_bn = OPTION_LABELS_BN.get(key, key)
            if key == correct_answer:
                desc = f"{key_bn} ({opt_text}) হলো সঠিক উত্তর, যা প্রশ্নের প্রদত্ত তথ্যের সাথে সামঞ্জস্যপূর্ণ।"
            else:
                desc = f"{key_bn} ({opt_text}) বিভ্রান্তিকর বিকল্প; এটি সঠিক উত্তর {correct_bn}-এর সাথে মেলে না।"
            option_explanations.append(
                OptionExplanation(option_key=key, explanation=desc)  # type: ignore[arg-type]
            )

        extra_context = (
            f" তথ্যসূত্র: {static_explanation}"
            if isinstance(static_explanation, str) and static_explanation.strip()
            else ""
        )

        output = QuestionExplanationAIOutput(
            concept_summary=(
                f"প্রশ্নটি {subject_name} বিষয়ের '{topic_name}' টপিক থেকে নেওয়া হয়েছে। "
                f"বিসিএস প্রিলিমিনারি পরীক্ষার জন্য এই অংশের মৌলিক ধারণা পরিষ্কার রাখা জরুরি।"
            ),
            why_correct=(
                f"প্রদত্ত তথ্য অনুযায়ী সঠিক উত্তর {correct_bn} ({correct_text})।{extra_context}"
            ),
            selected_answer_feedback=selected_feedback,
            option_explanations=option_explanations,
            key_concept=f"{subject_name}: {topic_name}",
            memory_tip=(
                f"সহজে মনে রাখতে '{topic_name}' টপিকের সাথে সঠিক উত্তর '{correct_text}' মিলিয়ে নোট করে রাখুন।"
            ),
        )

        digest = hashlib.sha256(request.prompt.encode("utf-8")).hexdigest()[:12]
        return AIProviderResult(
            output=output,
            provider=self.provider_name,
            model=self._model,
            provider_request_id=f"mock-{digest}",
            input_tokens=120,
            output_tokens=180,
            thought_tokens=0,
            total_tokens=300,
            duration_ms=1,
        )

    def generate_weakness_analysis(
        self,
        request: AIProviderRequest,
    ) -> AIWeaknessProviderResult:
        """Return deterministic Bangla weakness analysis anchored strictly to supplied IDs."""
        stats: dict = dict(request.context_summary.get("statistics") or {})
        subjects = list(stats.get("subjects") or [])
        topics = list(stats.get("topics") or [])
        vault = dict(stats.get("mistake_vault_summary") or {})

        topics_by_subject: dict[str, list[dict]] = {}
        for t in topics:
            sid = str(t["subject_id"])
            topics_by_subject.setdefault(sid, []).append(t)

        subject_analyses: list[WeakSubjectAnalysis] = []
        recommendations: list[WeaknessRecommendation] = []
        weak_names: list[str] = []

        for subj in subjects:
            sid = uuid.UUID(str(subj["subject_id"]))
            classification = str(subj.get("classification") or "insufficient_data")
            sample_ok = bool(subj.get("sample_sufficient"))
            if not sample_ok:
                classification = "insufficient_data"

            subj_name = str(subj.get("subject_name") or "বিষয়")
            acc = subj.get("accuracy")
            cov = subj.get("coverage")

            if classification == "weak":
                weak_names.append(subj_name)
                explanation = (
                    f"{subj_name} বিষয়ে সঠিকতার হার {acc}% এবং উত্তর প্রদানের হার {cov}%। "
                    f"নিয়মিত টপিকভিত্তিক অনুশীলনের মাধ্যমে এই বিষয়ে দ্রুত উন্নতি সম্ভব।"
                )
            elif classification == "moderate":
                explanation = (
                    f"{subj_name} বিষয়ে সঠিকতার হার {acc}% ও উত্তর প্রদানের হার {cov}%। "
                    f"ভিত্তি ভালো হলেও নির্ভুলতা আরও বাড়ানোর সুযোগ রয়েছে।"
                )
            elif classification == "strong":
                explanation = (
                    f"{subj_name} বিষয়ে {acc}% সঠিকতার হার নিয়ে আপনার প্রস্তুতি দৃঢ় অবস্থানে রয়েছে।"
                )
            else:
                explanation = (
                    f"{subj_name} বিষয়ে এখনো পর্যাপ্ত উত্তর দেওয়া প্রশ্ন ({subj.get('answered_questions', 0)}টি) না থাকায় "
                    f"নিশ্চিত শ্রেণিবিন্যাস করা হয়নি।"
                )

            weak_topics_out: list[WeakTopicAnalysis] = []
            for t in topics_by_subject.get(str(sid), []):
                tid = uuid.UUID(str(t["topic_id"]))
                t_name = str(t.get("topic_name") or "টপিক")
                if t.get("sample_sufficient") and t.get("classification") in ("weak", "moderate"):
                    weak_topics_out.append(
                        WeakTopicAnalysis(
                            topic_id=tid,
                            explanation=(
                                f"{t_name} টপিকে সঠিকতার হার {t.get('accuracy')}% "
                                f"(উত্তর দেওয়া প্রশ্ন: {t.get('answered_questions', 0)}টি)।"
                            ),
                            recommendation=f"{subj_name} অনুশীলনে '{t_name}' টপিকটি পুনরায় পড়ুন।",
                        )
                    )
                    if len(recommendations) < 6:
                        recommendations.append(
                            WeaknessRecommendation(
                                subject_id=sid,
                                topic_id=tid,
                                priority="high" if t.get("classification") == "weak" else "medium",
                                action=f"{subj_name} ({t_name}) অনুশীলন করুন",
                                reason=(
                                    f"পরীক্ষায় '{t_name}' টপিকে সঠিকতার হার {t.get('accuracy')}% হওয়ায় অতিরিক্ত অনুশীলন প্রয়োজন।"
                                ),
                            )
                        )

            subject_analyses.append(
                WeakSubjectAnalysis(
                    subject_id=sid,
                    classification=classification,  # type: ignore[arg-type]
                    explanation=explanation,
                    weak_topics=weak_topics_out,
                )
            )

            if classification in ("weak", "moderate") and not weak_topics_out and len(recommendations) < 6:
                recommendations.append(
                    WeaknessRecommendation(
                        subject_id=sid,
                        topic_id=None,
                        priority="high" if classification == "weak" else "medium",
                        action=f"{subj_name} বিষয়ের প্রশ্ন অনুশীলন করুন",
                        reason=f"{subj_name} বিষয়ে বর্তমান সঠিকতা {acc}% হওয়ায় নিয়মিত পুনরালোচনা দরকার।",
                    )
                )

        if not recommendations and subjects:
            first_subj = subjects[0]
            recommendations.append(
                WeaknessRecommendation(
                    subject_id=uuid.UUID(str(first_subj["subject_id"])),
                    topic_id=None,
                    priority="low",
                    action=f"{first_subj.get('subject_name', 'বিষয়')} বিষয়ে নিয়মিত অনুশীলন চালিয়ে যান",
                    reason="সামগ্রিক প্রস্তুতি ধরে রাখতে ও নতুন প্রশ্নের সাথে পরিচিত হতে অনুশীলন সহায়ক।",
                )
            )

        patterns: list[MistakePatternAnalysis] = []
        active_items = int(vault.get("active_items") or 0)
        mastered_items = int(vault.get("mastered_items") or 0)
        cum_wrong = int(vault.get("cumulative_wrong_count") or 0)
        cum_skip = int(vault.get("cumulative_skipped_count") or 0)
        first_sid = uuid.UUID(str(subjects[0]["subject_id"])) if subjects else None

        if cum_wrong > 0:
            patterns.append(
                MistakePatternAnalysis(
                    pattern_type="repeated_wrong",
                    subject_id=first_sid,
                    topic_id=None,
                    explanation=f"ভুলের খাতায় মোট {cum_wrong} বার ভুল উত্তরের পুনরাবৃত্তি চিহ্নিত হয়েছে।",
                    recommendation="ভুলের খাতায় থাকা সক্রিয় প্রশ্নগুলো পুনরায় অনুশীলন করুন।",
                )
            )
        if cum_skip > 0:
            patterns.append(
                MistakePatternAnalysis(
                    pattern_type="repeated_skipped",
                    subject_id=first_sid,
                    topic_id=None,
                    explanation=f"পরীক্ষায় মোট {cum_skip} বার প্রশ্ন উত্তর না দিয়ে বাদ দেওয়ার প্রবণতা দেখা গেছে।",
                    recommendation="বাদ পড়া প্রশ্নগুলোর মূল ধারণা অনুশীলন করে উত্তর প্রদানের আত্মবিশ্বাস বাড়ান।",
                )
            )
        if active_items > 0:
            patterns.append(
                MistakePatternAnalysis(
                    pattern_type="unmastered",
                    subject_id=first_sid,
                    topic_id=None,
                    explanation=f"এখনো {active_items}টি ভুলের প্রশ্ন আয়ত্তে আসা বাকি রয়েছে।",
                    recommendation="দৈনিক অনুশীলন সারি থেকে সক্রিয় ভুলগুলো সমাধান করুন।",
                )
            )
        if mastered_items > 0:
            patterns.append(
                MistakePatternAnalysis(
                    pattern_type="mastered",
                    subject_id=first_sid,
                    topic_id=None,
                    explanation=f"ইতিমধ্যেই {mastered_items}টি ভুলের প্রশ্ন সফলভাবে আয়ত্তে এসেছে।",
                    recommendation="এই ধারাবাহিকতা বজায় রেখে পরবর্তী মক পরীক্ষায় অংশ নিন।",
                )
            )

        total_exams = int(stats.get("total_exams") or 0)
        acc_overall = stats.get("accuracy")
        cov_overall = stats.get("coverage")
        focus_note = (
            f"বিশেষত {', '.join(weak_names)} বিষয়ে বাড়তি নজর দেওয়া জরুরি।"
            if weak_names
            else "পর্যাপ্ত তথ্য থাকা বিষয়গুলোতে ধারাবাহিক অনুশীলন বজায় রাখুন।"
        )
        summary = (
            f"নির্বাচিত সময়সীমায় সম্পন্ন {total_exams}টি পরীক্ষায় আপনার সামগ্রিক সঠিকতার হার "
            f"{acc_overall if acc_overall is not None else 0}% এবং উত্তর প্রদানের হার "
            f"{cov_overall if cov_overall is not None else 0}%। {focus_note}"
        )

        output = WeaknessAnalysisAIOutput(
            summary=summary,
            subject_analyses=subject_analyses,
            recurring_patterns=patterns,
            recommendations=recommendations,
        )

        digest = hashlib.sha256(request.prompt.encode("utf-8")).hexdigest()[:12]
        return AIWeaknessProviderResult(
            output=output,
            provider=self.provider_name,
            model=self._model,
            provider_request_id=f"mock-wa-{digest}",
            input_tokens=220,
            output_tokens=340,
            thought_tokens=0,
            total_tokens=560,
            duration_ms=2,
        )

    def generate_study_strategy(
        self,
        request: AIProviderRequest,
    ) -> AIStudyStrategyProviderResult:
        """Deterministically build a realistic structured BCS study plan from context."""
        ctx = dict(request.context_summary or {})
        if not ctx:
            match = re.search(
                r"<study_context>\s*(.*?)\s*</study_context>",
                request.prompt,
                re.DOTALL,
            )
            if match:
                try:
                    ctx = json.loads(match.group(1))
                except json.JSONDecodeError:
                    ctx = {}

        prefs = ctx.get("preferences") or {}
        duration_days = int(prefs.get("duration_days") or 7)
        daily_budget = max(15, int(prefs.get("available_minutes_per_day") or 90))
        intensity = str(prefs.get("intensity") or "balanced")
        language = str(prefs.get("language") or request.language or "bn")
        plan_type = str(ctx.get("plan_type") or "starter")

        valid_days = list(ctx.get("valid_study_days") or [])
        if not valid_days:
            valid_days = [
                {"day_number": i, "weekday": (i - 1) % 7}
                for i in range(1, duration_days + 1)
            ]

        subjects = list(ctx.get("subjects") or [])
        topics = list(ctx.get("topics") or [])
        vault = ctx.get("mistake_vault") or {}
        vault_accessible = bool(vault.get("accessible"))
        active_mistakes = int(vault.get("active_items") or 0)

        exams = list(ctx.get("exams") or [])
        quick_exam = next(
            (e for e in exams if e.get("mode_code") == "quick_commute" and e.get("accessible")),
            None,
        )
        full_exam = next(
            (e for e in exams if e.get("mode_code") == "full_mock" and e.get("accessible")),
            None,
        )

        # Group topics by subject_id for grounded assignments.
        topics_by_subject: dict[str, list[dict]] = {}
        for t in topics:
            sid = str(t.get("subject_id"))
            topics_by_subject.setdefault(sid, []).append(t)

        # Order subjects: focus/weak first, then moderate/other.
        focus_ids = {str(fid) for fid in (prefs.get("focus_subject_ids") or [])}

        def _subj_sort_key(s: dict) -> tuple[int, int, str]:
            sid = str(s.get("subject_id"))
            cls_rank = {"weak": 0, "moderate": 1, "insufficient_data": 2, "strong": 3}.get(
                str(s.get("classification") or "insufficient_data"), 2
            )
            focus_rank = 0 if sid in focus_ids else 1
            return (focus_rank, cls_rank, str(s.get("name") or ""))

        ordered_subjects = sorted(subjects, key=_subj_sort_key)

        tasks: list[StudyStrategyTaskAIOutput] = []
        subj_idx = 0
        quick_used = 0
        full_used = 0

        for pos_idx, day_info in enumerate(valid_days):
            day_number = int(day_info["day_number"])
            remaining = daily_budget
            day_tasks: list[StudyStrategyTaskAIOutput] = []

            subj = (
                ordered_subjects[subj_idx % len(ordered_subjects)]
                if ordered_subjects
                else None
            )
            subj_idx += 1
            sid = uuid.UUID(str(subj["subject_id"])) if subj else None
            subj_name = str(subj.get("name") or "বিসিএস বিষয়") if subj else "সাধারণ প্রস্তুতি"
            subj_topics = topics_by_subject.get(str(sid), []) if sid else []
            topic = subj_topics[pos_idx % len(subj_topics)] if subj_topics else None
            tid = uuid.UUID(str(topic["topic_id"])) if topic else None
            topic_name = str(topic.get("name")) if topic else None

            is_weekly_review = (day_number % 7 == 0) or (
                pos_idx == len(valid_days) - 1 and len(valid_days) >= 3
            )

            # Task 1: Core study or weekly revision
            primary_target = (
                min(remaining, max(15, int(daily_budget * 0.5)))
                if daily_budget >= 35
                else remaining
            )
            if is_weekly_review:
                title = (
                    f"Weekly Revision: {subj_name}"
                    if language == "en"
                    else f"সাপ্তাহিক পুনরালোচনা: {subj_name}"
                )
                desc = (
                    f"Consolidate notes and key concepts covered this week in {subj_name}."
                    if language == "en"
                    else f"এই সপ্তাহে পড়া {subj_name} ও গুরুত্বপূর্ণ সূত্র-তথ্য দ্রুত রিভিশন দিন।"
                )
                day_tasks.append(
                    StudyStrategyTaskAIOutput(
                        day_number=day_number,
                        title=title,
                        description=desc,
                        activity_type="weekly_revision",
                        priority="high",
                        subject_id=sid,
                        topic_id=tid,
                        exam_id=None,
                        estimated_minutes=primary_target,
                    )
                )
            else:
                focus_label = f"{subj_name} — {topic_name}" if topic_name else subj_name
                is_weak = subj and subj.get("classification") == "weak"
                title = (
                    f"Topic Revision: {focus_label}"
                    if language == "en"
                    else f"টপিক রিভিশন: {focus_label}"
                )
                desc = (
                    f"Study core BCS Preliminary concepts for {focus_label}."
                    if language == "en"
                    else f"{focus_label} অধ্যায়ের মূল ধারণা, নোট ও গুরুত্বপূর্ণ তথ্য মনোযোগ দিয়ে পড়ুন।"
                )
                day_tasks.append(
                    StudyStrategyTaskAIOutput(
                        day_number=day_number,
                        title=title,
                        description=desc,
                        activity_type="topic_revision",
                        priority="high" if is_weak else "medium",
                        subject_id=sid,
                        topic_id=tid,
                        exam_id=None,
                        estimated_minutes=primary_target,
                    )
                )
            remaining -= primary_target

            # Task 2 (if time allows): Exam, Mistake Vault, or Anushilon Practice
            if remaining >= 15:
                added_second = False
                if (
                    full_exam is not None
                    and remaining >= 60
                    and pos_idx in {len(valid_days) - 1, max(1, len(valid_days) // 2)}
                    and full_used < 2
                ):
                    full_used += 1
                    ex_mins = min(remaining, 60)
                    day_tasks.append(
                        StudyStrategyTaskAIOutput(
                            day_number=day_number,
                            title=(
                                f"Full Mock Exam: {full_exam['title']}"
                                if language == "en"
                                else f"পূর্ণাঙ্গ মক পরীক্ষা: {full_exam['title']}"
                            ),
                            description=(
                                "Complete a timed Full Mock examination and review the scorecard."
                                if language == "en"
                                else "নির্ধারিত সময়ের মধ্যে পূর্ণাঙ্গ মক পরীক্ষা দিয়ে নিজের অবস্থান যাচাই করুন।"
                            ),
                            activity_type="full_mock_exam",
                            priority="high",
                            subject_id=None,
                            topic_id=None,
                            exam_id=uuid.UUID(str(full_exam["exam_id"])),
                            estimated_minutes=ex_mins,
                        )
                    )
                    remaining -= ex_mins
                    added_second = True
                elif (
                    quick_exam is not None
                    and remaining >= 30
                    and pos_idx % 3 == 2
                    and quick_used < 4
                ):
                    quick_used += 1
                    ex_mins = min(remaining, 30)
                    day_tasks.append(
                        StudyStrategyTaskAIOutput(
                            day_number=day_number,
                            title=(
                                f"Quick Commute Exam: {quick_exam['title']}"
                                if language == "en"
                                else f"কুইক কমিউট পরীক্ষা: {quick_exam['title']}"
                            ),
                            description=(
                                "Take today's timed Quick Commute exam to build speed and accuracy."
                                if language == "en"
                                else "দৈনিক কুইক কমিউট পরীক্ষায় অংশ নিয়ে সময় ব্যবস্থাপনা ও সঠিকতা বাড়ান।"
                            ),
                            activity_type="quick_commute_exam",
                            priority="medium",
                            subject_id=None,
                            topic_id=None,
                            exam_id=uuid.UUID(str(quick_exam["exam_id"])),
                            estimated_minutes=ex_mins,
                        )
                    )
                    remaining -= ex_mins
                    added_second = True
                elif (
                    vault_accessible
                    and active_mistakes > 0
                    and pos_idx % 2 == 1
                ):
                    mv_mins = min(remaining, 25 if intensity == "relaxed" else 30)
                    day_tasks.append(
                        StudyStrategyTaskAIOutput(
                            day_number=day_number,
                            title=(
                                "Mistake Vault Retry"
                                if language == "en"
                                else "ভুলের খাতা পুনরাবৃত্তি ও অনুশীলন"
                            ),
                            description=(
                                f"Re-solve active questions ({active_mistakes} pending) from your Mistake Vault."
                                if language == "en"
                                else f"ভুলের খাতায় থাকা সক্রিয় প্রশ্নগুলো ({active_mistakes}টি) পুনরায় অনুশীলন করে আয়ত্তে আনুন।"
                            ),
                            activity_type="mistake_vault_review",
                            priority="high",
                            subject_id=sid,
                            topic_id=None,
                            exam_id=None,
                            estimated_minutes=mv_mins,
                        )
                    )
                    remaining -= mv_mins
                    added_second = True

                if not added_second and remaining >= 10:
                    pr_mins = (
                        min(remaining, 35)
                        if intensity != "relaxed"
                        else min(remaining, 25)
                    )
                    focus_label = f"{subj_name}" if not topic_name else f"{subj_name} ({topic_name})"
                    day_tasks.append(
                        StudyStrategyTaskAIOutput(
                            day_number=day_number,
                            title=(
                                f"Anushilon Practice: {focus_label}"
                                if language == "en"
                                else f"অনুশীলন: {focus_label}"
                            ),
                            description=(
                                "Solve MCQ questions carefully in Anushilon and read explanations."
                                if language == "en"
                                else "অনুশীলন পাতায় বিষয়ভিত্তিক প্রশ্ন সমাধান করে ব্যাখ্যাগুলো ভালোভাবে দেখুন।"
                            ),
                            activity_type="anushilon_practice",
                            priority="medium",
                            subject_id=sid,
                            topic_id=tid,
                            exam_id=None,
                            estimated_minutes=pr_mins,
                        )
                    )
                    remaining -= pr_mins

            # Task 3 (for intensive schedules with remaining minutes)
            if intensity == "intensive" and remaining >= 15 and ordered_subjects:
                next_subj = ordered_subjects[(subj_idx) % len(ordered_subjects)]
                next_sid = uuid.UUID(str(next_subj["subject_id"]))
                next_name = str(next_subj.get("name") or "বিসিএস বিষয়")
                extra_mins = min(remaining, 25)
                day_tasks.append(
                    StudyStrategyTaskAIOutput(
                        day_number=day_number,
                        title=(
                            f"Rapid MCQ Drill: {next_name}"
                            if language == "en"
                            else f"দ্রুত অনুশীলন: {next_name}"
                        ),
                        description=(
                            f"Do a quick practice set on {next_name} before wrapping up."
                            if language == "en"
                            else f"দিনের শেষে {next_name} বিষয়ে দ্রুত কিছু প্রশ্ন চর্চা করুন।"
                        ),
                        activity_type="anushilon_practice",
                        priority="low",
                        subject_id=next_sid,
                        topic_id=None,
                        exam_id=None,
                        estimated_minutes=extra_mins,
                    )
                )

            tasks.extend(day_tasks)

        if language == "en":
            plan_title = (
                f"{duration_days}-Day Foundation BCS Study Plan"
                if plan_type == "starter"
                else f"{duration_days}-Day Personalized BCS Study Plan"
            )
            plan_summary = (
                "Balanced foundation plan built from active PreliPath subjects, topics, and available exams."
                if plan_type == "starter"
                else "Personalized schedule prioritizing your weak subjects, active Mistake Vault items, and exam practice."
            )
        else:
            plan_title = (
                f"{duration_days} দিনের বিসিএস প্রারম্ভিক স্টাডি প্ল্যান"
                if plan_type == "starter"
                else f"{duration_days} দিনের ব্যক্তিগত বিসিএস স্টাডি প্ল্যান"
            )
            plan_summary = (
                "এখনো পর্যাপ্ত পরীক্ষার ফলাফল না থাকায় সক্রিয় বিষয়, টপিক ও উপলব্ধ পরীক্ষার সমন্বয়ে একটি ভারসাম্যপূর্ণ প্রারম্ভিক পরিকল্পনা তৈরি করা হয়েছে।"
                if plan_type == "starter"
                else "আপনার পরীক্ষার দুর্বলতা বিশ্লেষণ ও ভুলের খাতার তথ্যের ভিত্তিতে দুর্বল বিষয়, পুনরাবৃত্তি এবং পরীক্ষার সমন্বয়ে এই কাস্টম স্টাডি প্ল্যান তৈরি করা হয়েছে।"
            )

        output = StudyStrategyAIOutput(
            title=plan_title,
            summary=plan_summary,
            tasks=tasks,
        )
        digest = hashlib.sha256(request.prompt.encode("utf-8")).hexdigest()[:12]
        return AIStudyStrategyProviderResult(
            output=output,
            provider=self.provider_name,
            model=self._model,
            provider_request_id=f"mock-ss-{digest}",
            input_tokens=280,
            output_tokens=620,
            thought_tokens=0,
            total_tokens=900,
            duration_ms=2,
        )
