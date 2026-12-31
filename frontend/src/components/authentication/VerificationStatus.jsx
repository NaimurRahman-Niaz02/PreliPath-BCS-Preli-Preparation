import { AlertCircle, CheckCircle2, Clock, Loader2, ShieldX } from 'lucide-react'

const STATE_META = {
  verifying: {
    Icon: Loader2,
    iconBg: 'bg-brand-cream text-brand-forest',
    spin: true,
    heading: 'আপনার ইমেইল যাচাই করা হচ্ছে...',
    description: 'অনুগ্রহ করে কয়েক মুহূর্ত অপেক্ষা করুন।',
  },
  success: {
    Icon: CheckCircle2,
    iconBg: 'bg-brand-sage/15 text-brand-forest',
    spin: false,
    heading: 'আপনার ইমেইল সফলভাবে যাচাই হয়েছে!',
    description:
      'আপনার PreliPath অ্যাকাউন্ট তৈরি হয়েছে। এখন আপনি আপনার প্রস্তুতি শুরু করতে পারেন।',
  },
  expired: {
    Icon: Clock,
    iconBg: 'bg-brand-maroon/10 text-brand-maroon',
    spin: false,
    heading: 'যাচাইকরণ লিংকের মেয়াদ শেষ হয়েছে।',
    description:
      'নিরাপত্তার জন্য যাচাইকরণ লিংক নির্দিষ্ট সময় পর মেয়াদোত্তীর্ণ হয়। নিচের বাটনে ক্লিক করে নতুন লিংক অনুরোধ করুন।',
  },
  used: {
    Icon: ShieldX,
    iconBg: 'bg-brand-cream text-brand-maroon',
    spin: false,
    heading: 'এই যাচাইকরণ লিংকটি ইতিমধ্যে ব্যবহৃত হয়েছে।',
    description:
      'আপনার অ্যাকাউন্ট ইতিমধ্যে যাচাই হয়ে থাকলে লগইন করুন, অথবা নতুন করে যাচাইকরণ লিংক অনুরোধ করুন।',
  },
  invalid: {
    Icon: AlertCircle,
    iconBg: 'bg-app-error/10 text-app-error',
    spin: false,
    heading: 'যাচাইকরণ লিংকটি সঠিক নয়।',
    description:
      'লিংকটি অসম্পূর্ণ, পরিবর্তিত অথবা বাতিল হয়ে গেছে। অনুগ্রহ করে ইমেইলের সর্বশেষ লিংক ব্যবহার করুন অথবা পুনরায় চেষ্টা করুন।',
  },
}

export default function VerificationStatus({
  state,
  customError = '',
  children = null,
}) {
  const meta = STATE_META[state] || STATE_META.invalid
  const Icon = meta.Icon

  return (
    <div className="space-y-5 text-center" role="status" aria-live="polite">
      <div
        className={`mx-auto flex h-14 w-14 items-center justify-center rounded-2xl ${meta.iconBg}`}
      >
        <Icon
          className={`h-7 w-7 ${meta.spin ? 'animate-spin' : ''}`}
          aria-hidden="true"
        />
      </div>

      <div className="space-y-2">
        <h1 className="text-xl font-bold text-app-text sm:text-2xl">
          {meta.heading}
        </h1>
        <p className="text-sm leading-relaxed text-app-muted">
          {customError || meta.description}
        </p>
      </div>

      {children}
    </div>
  )
}
