"""Deterministic offline AI provider for automated tests and permitted local dev."""

import hashlib

from app.schemas.ai import OptionExplanation, QuestionExplanationAIOutput
from app.services.ai.providers.base import (
    AIProviderRequest,
    AIProviderResult,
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
