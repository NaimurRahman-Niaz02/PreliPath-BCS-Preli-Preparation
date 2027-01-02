import assert from 'node:assert/strict'
import test from 'node:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { createServer } from 'vite'

const samplePlans = [
  {
    code: 'FREE',
    name: 'Free',
    name_bn: 'ফ্রি',
    badge_bn: 'ডিফল্ট প্ল্যান',
    description_bn: 'নতুন অ্যাকাউন্ট খুললেই সক্রিয়।',
    is_default_free: true,
    billing_options: [],
    notes_bn: ['কোনো পেমেন্ট প্রয়োজন নেই'],
  },
  {
    code: 'PRO',
    name: 'Pro',
    name_bn: 'প্রো',
    badge_bn: 'মাসিক ও বার্ষিক',
    description_bn: 'মাসিক ও বার্ষিক প্রো প্ল্যান।',
    is_default_free: false,
    billing_options: [
      {
        billing_cycle: 'monthly',
        label: 'Monthly',
        label_bn: 'মাসিক',
        duration_months: 1,
        duration_label_bn: '১ ক্যালেন্ডার মাস',
        price: '199.00',
        currency: 'BDT',
      },
      {
        billing_cycle: 'yearly',
        label: 'Yearly',
        label_bn: 'বার্ষিক',
        duration_months: 12,
        duration_label_bn: '১ ক্যালেন্ডার বছর',
        price: '1990.00',
        currency: 'BDT',
      },
    ],
    notes_bn: ['মেয়াদ শেষে স্বয়ংক্রিয় ফ্রি'],
  },
]

test('updated landing navigation, drawer, sections, and pricing render cleanly', async () => {
  const vite = await createServer({
    logLevel: 'silent',
    server: { middlewareMode: true },
    appType: 'custom',
  })

  try {
    const [
      { default: Navbar },
      { default: SidebarDrawer },
      { default: HeroSection },
      { default: TodaysExamSection },
      { default: PlatformIntroSection },
      { default: PlatformFeaturesSection },
      { default: HowItWorksSection },
      { default: PricingSection },
      { default: Footer },
    ] = await Promise.all([
      vite.ssrLoadModule('/src/components/layout/Navbar.jsx'),
      vite.ssrLoadModule('/src/components/layout/SidebarDrawer.jsx'),
      vite.ssrLoadModule('/src/components/landing/HeroSection.jsx'),
      vite.ssrLoadModule('/src/components/landing/TodaysExamSection.jsx'),
      vite.ssrLoadModule('/src/components/landing/PlatformIntroSection.jsx'),
      vite.ssrLoadModule('/src/components/landing/PlatformFeaturesSection.jsx'),
      vite.ssrLoadModule('/src/components/landing/HowItWorksSection.jsx'),
      vite.ssrLoadModule('/src/components/landing/PricingSection.jsx'),
      vite.ssrLoadModule('/src/components/layout/Footer.jsx'),
    ])

    // 1. Navbar hamburger has border-0 for mobile view & plan pill works cleanly
    const visitorNavHtml = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(Navbar, { isAuthenticated: false })
      )
    )
    assert.match(visitorNavHtml, /border-0/)
    assert.match(visitorNavHtml, /lg:hidden/)
    assert.match(visitorNavHtml, /href="\/results"/)
    assert.match(visitorNavHtml, /href="\/mistake-vault"/)
    assert.match(visitorNavHtml, /href="\/ai-analysis"/)
    assert.match(visitorNavHtml, /href="\/ai-study-plan"/)
    assert.match(visitorNavHtml, /href="\/plans"/)
    assert.match(visitorNavHtml, /আপগ্রেড/)
    assert.doesNotMatch(visitorNavHtml, />Free<|>Pro</)

    const proNavHtml = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(Navbar, {
          isAuthenticated: true,
          user: { full_name: 'Pro Student' },
          subscriptionStatus: { effective_plan: 'pro', is_pro: true },
        })
      )
    )
    assert.match(proNavHtml, />Pro</)

    // 2. SidebarDrawer includes AI Analysis & Study Plan in main menu, centers Pro pill vertically
    const drawerHtml = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(SidebarDrawer, {
          isOpen: true,
          isAuthenticated: true,
          isAdmin: true,
          user: { full_name: 'Admin User', email: 'admin@prelipath.com' },
          subscriptionStatus: { effective_plan: 'pro', is_pro: true },
        })
      )
    )
    assert.match(drawerHtml, /justify-end/)
    assert.doesNotMatch(drawerHtml, /PreliPath লোগো/)
    assert.doesNotMatch(drawerHtml, />ড্যাশবোর্ড</)
    assert.match(drawerHtml, /মেনু বন্ধ করুন/)
    assert.match(drawerHtml, /Admin User/)
    assert.match(drawerHtml, /self-center/)
    assert.match(drawerHtml, /href="\/ai-analysis"/)
    assert.match(drawerHtml, /href="\/ai-study-plan"/)

    // 3. Hero links to /practice & /plans and centers buttons horizontally
    const heroHtml = renderToStaticMarkup(
      React.createElement(MemoryRouter, null, React.createElement(HeroSection))
    )
    assert.doesNotMatch(heroHtml, /বিসিএস প্রিলিমিনারি প্রস্তুতি প্ল্যাটফর্ম/)
    assert.match(heroHtml, /href="\/practice"/)
    assert.match(heroHtml, /href="\/plans"/)
    assert.match(heroHtml, /justify-center/)
    assert.match(heroHtml, /বিষয়ভিত্তিক অনুশীলন/)
    assert.match(heroHtml, /পরীক্ষা ও মূল্যায়ন/)

    // 4. TodaysExamSection renders 2-line title, HH:MM:SS clock, no +1/-0.5, topic note
    const examHtml = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(TodaysExamSection, {
          initialOverview: {
            server_time_utc: '2027-01-02T07:00:00Z',
            next_occurrence: {
              slug: 'daily-quick-commute',
              title_bn: 'দৈনিক কুইক কমিউট',
              occurrence_date: '2027-01-02',
              start_time_local: '21:00',
              timezone: 'Asia/Dhaka',
              starts_at_utc: '2027-01-02T15:00:00Z',
              ends_at_utc: '2027-01-02T15:30:00Z',
              exam_mode: { duration_minutes: 30, target_question_count: 50 },
            },
          },
        })
      )
    )
    assert.match(examHtml, /দৈনিক কুইক কমিউট/)
    assert.match(examHtml, /০৮:০০:০০/)
    assert.match(examHtml, /৫০ নম্বর/)
    assert.doesNotMatch(examHtml, /\+১|-\০\.৫/)
    assert.match(examHtml, /সকল টপিক/)

    // 5. Intro, Features, Steps have centered headers, right-side icons, and bottom-right details CTA
    const introHtml = renderToStaticMarkup(React.createElement(PlatformIntroSection))
    assert.match(introHtml, /bg-brand-forest/)
    assert.match(introHtml, /text-center/)
    assert.match(introHtml, /আপনার বিসিএস প্রস্তুতির একটি নির্ভরযোগ্য সঙ্গী/)

    const featuresHtml = renderToStaticMarkup(
      React.createElement(MemoryRouter, null, React.createElement(PlatformFeaturesSection))
    )
    assert.match(featuresHtml, /প্রস্তুতি নিন/)
    assert.match(featuresHtml, /justify-end/)
    assert.doesNotMatch(featuresHtml, /শীঘ্রই আসছে/)

    const stepsHtml = renderToStaticMarkup(React.createElement(HowItWorksSection))
    assert.match(stepsHtml, /যেভাবে এগিয়ে যাবেন/)
    assert.doesNotMatch(stepsHtml, /এখনই সক্রিয়|ধাপে ধাপে চালু হবে/)

    // 6. PricingSection uses centered header, side-by-side grid-cols-2, and links all buttons to /plans
    const pricingHtml = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(PricingSection, {
          plans: samplePlans,
          selectedBilling: 'yearly',
          isAuthenticated: false,
        })
      )
    )
    assert.match(pricingHtml, /grid-cols-2/)
    assert.match(pricingHtml, /৳১,৯৯০/)
    assert.match(pricingHtml, /href="\/plans"/)
    assert.match(pricingHtml, /প্ল্যান সম্পর্কে বিস্তারিত দেখুন/)
    assert.doesNotMatch(pricingHtml, /কোনো পেমেন্ট প্রয়োজন নেই</)

    const footerHtml = renderToStaticMarkup(
      React.createElement(MemoryRouter, null, React.createElement(Footer, { isAuthenticated: false }))
    )
    assert.match(footerHtml, /© ২০২৭ PreliPath/)
  } finally {
    await vite.close()
  }
})
