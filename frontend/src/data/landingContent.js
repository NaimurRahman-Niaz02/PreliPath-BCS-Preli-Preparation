import {
  BarChart3,
  BookOpenCheck,
  BookmarkX,
  CalendarCheck2,
  ClipboardCheck,
  CreditCard,
  Home,
  Shield,
  Sparkles,
  UserCheck,
} from 'lucide-react'

export const PRIMARY_NAV_ITEMS = [
  {
    id: 'home',
    label: 'হোম',
    subtitle: 'Home',
    to: '/',
    Icon: Home,
    comingSoon: false,
  },
  {
    id: 'exams',
    label: 'পরীক্ষা',
    subtitle: 'Porikkha',
    to: '/exams',
    Icon: ClipboardCheck,
    comingSoon: false,
    description: 'নিজের প্রস্তুতি যাচাই করতে পরীক্ষাভিত্তিক অনুশীলনের অভিজ্ঞতা।',
  },
  {
    id: 'practice',
    label: 'অনুশীলন',
    subtitle: 'Onushilon',
    to: '/practice',
    Icon: BookOpenCheck,
    comingSoon: false,
    description: 'বিষয়ভিত্তিক অনুশীলনের মাধ্যমে প্রস্তুতি আরও শক্তিশালী করুন।',
  },
  {
    id: 'results',
    label: 'সাম্প্রতিক ফলাফল',
    navLabel: 'ফলাফল',
    subtitle: 'Samprotik Folafol',
    to: '/results',
    Icon: BarChart3,
    comingSoon: false,
    description: 'নিজের সাম্প্রতিক পারফরম্যান্স এক জায়গায় দেখার সুবিধা।',
  },
  {
    id: 'mistake-vault',
    label: 'ভুলের খাতা',
    subtitle: 'Vuler Khata',
    to: '/mistake-vault',
    Icon: BookmarkX,
    comingSoon: false,
    description: 'যেসব প্রশ্নে ভুল হয়েছে, সেগুলো পুনরায় পর্যালোচনার ধারণা।',
  },
  {
    id: 'ai-analysis',
    label: 'দুর্বলতা বিশ্লেষণ',
    navLabel: 'AI বিশ্লেষণ',
    subtitle: 'AI Analysis',
    to: '/ai-analysis',
    Icon: Sparkles,
    comingSoon: false,
    sidebarOnly: true,
    description: 'AI দিয়ে পরীক্ষার দুর্বল বিষয় ও টপিক বিশ্লেষণ করুন।',
  },
  {
    id: 'ai-study-plan',
    label: 'স্টাডি প্ল্যান',
    subtitle: 'AI Study Plan',
    to: '/ai-study-plan',
    Icon: CalendarCheck2,
    comingSoon: false,
    sidebarOnly: true,
    description: 'ব্যক্তিগতকৃত AI স্টাডি প্ল্যান তৈরি ও অনুসরণ করুন।',
  },
]

export const ACCOUNT_NAV_ITEMS = [
  {
    id: 'profile',
    label: 'প্রোফাইল',
    subtitle: 'Profile',
    to: '/account',
    Icon: UserCheck,
    requiresAuth: true,
  },
  {
    id: 'subscription',
    label: 'সাবস্ক্রিপশন',
    subtitle: 'Subscription',
    to: '/plans',
    Icon: CreditCard,
    requiresAuth: false,
  },
  {
    id: 'admin',
    label: 'অ্যাডমিন',
    subtitle: 'Admin',
    to: '/admin',
    Icon: Shield,
    requiresAdmin: true,
  },
]

export const VALUE_PROPOSITIONS = [
  {
    id: 'organized',
    title: 'গোছানো প্রস্তুতি',
    description: 'নিজের প্রস্তুতিকে পরিকল্পিতভাবে এগিয়ে নেওয়া।',
  },
  {
    id: 'regular-practice',
    title: 'নিয়মিত অনুশীলন',
    description: 'নিয়মিত অনুশীলনের মাধ্যমে শেখা বিষয়গুলো যাচাই করা।',
  },
  {
    id: 'personal-progress',
    title: 'নিজের অগ্রগতি',
    description: 'ফলাফল ও ভুলগুলো পর্যালোচনা করে উন্নতির জায়গা চিহ্নিত করা।',
  },
]

export const PLATFORM_FEATURES = PRIMARY_NAV_ITEMS.filter(
  (item) => item.id !== 'home' && !item.sidebarOnly
)

export const HOW_IT_WORKS_STEPS = [
  {
    stepNumber: '১',
    title: 'অ্যাকাউন্ট তৈরি করুন',
    description: 'PreliPath-এ নিজের অ্যাকাউন্ট তৈরি করে যাত্রা শুরু করুন।',
    statusLabel: 'এখনই সক্রিয়',
  },
  {
    stepNumber: '২',
    title: 'প্রস্তুতি ও অনুশীলন করুন',
    description:
      'প্ল্যাটফর্মের প্রস্তুতি ও অনুশীলন সুবিধা ব্যবহার করুন যখন সেগুলো চালু হবে।',
    statusLabel: 'ধাপে ধাপে চালু হবে',
  },
  {
    stepNumber: '৩',
    title: 'নিজের অগ্রগতি পর্যালোচনা করুন',
    description: 'ফলাফল ও ভুল বিশ্লেষণের মাধ্যমে নিজের প্রস্তুতি আরও গোছান।',
    statusLabel: 'ধাপে ধাপে চালু হবে',
  },
]
