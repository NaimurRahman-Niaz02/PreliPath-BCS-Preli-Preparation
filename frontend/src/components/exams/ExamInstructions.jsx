import { Info } from 'lucide-react'

export default function ExamInstructions({
  instructions = [],
  actualQuestionCount = 0,
  targetQuestionCount = 0,
}) {
  return (
    <section className="rounded-2xl border border-app-border bg-app-surface p-5 sm:p-6">
      <h2 className="mb-3 text-base font-bold text-app-text sm:text-lg">
        নির্দেশনা ও নিয়মাবলি
      </h2>
      <ul className="list-disc space-y-2 pl-5 text-sm leading-relaxed text-app-text">
        {instructions.map((line, index) => (
          <li key={index}>{line}</li>
        ))}
        <li>
          প্রতিটি প্রশ্নের জন্য একটি মাত্র বিকল্প নির্বাচন করা যাবে এবং নির্বাচিত বিকল্পে আবার ক্লিক করলে উত্তর মুছে যাবে।
        </li>
        <li>
          সময় শেষ হওয়ার আগেই জমা না দিলে নির্ধারিত সময় শেষে উত্তরপত্র স্বয়ংক্রিয়ভাবে জমা হবে।
        </li>
      </ul>

      {actualQuestionCount > 0 && targetQuestionCount > actualQuestionCount ? (
        <div
          role="note"
          className="mt-4 flex items-start gap-2 rounded-xl border border-brand-sage/40 bg-brand-cream/45 p-3 text-xs text-app-text sm:text-sm"
        >
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-brand-maroon" aria-hidden="true" />
          <span>
            বর্তমান প্রশ্নব্যাংকে থাকা {actualQuestionCount}টি প্রকৃত প্রশ্নের ওপর ভিত্তি করে এই প্রশ্নপত্র প্রস্তুত করা হয়েছে (সর্বোচ্চ নম্বর {actualQuestionCount})।
          </span>
        </div>
      ) : null}
    </section>
  )
}
