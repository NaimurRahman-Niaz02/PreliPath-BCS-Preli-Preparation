"""Deterministic offline AI provider for automated tests and permitted local dev."""

import hashlib
import uuid

from app.schemas.ai import (
    MistakePatternAnalysis,
    OptionExplanation,
    QuestionExplanationAIOutput,
    WeaknessAnalysisAIOutput,
    WeaknessRecommendation,
    WeakSubjectAnalysis,
    WeakTopicAnalysis,
)
from app.services.ai.providers.base import (
    AIProviderRequest,
    AIProviderResult,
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
