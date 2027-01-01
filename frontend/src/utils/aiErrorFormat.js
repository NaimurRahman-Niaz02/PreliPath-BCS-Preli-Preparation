export const AI_MESSAGES = {
  loading: 'AI ব্যাখ্যা তৈরি হচ্ছে...',
  error: 'এই মুহূর্তে AI ব্যাখ্যা তৈরি করা যাচ্ছে না। আবার চেষ্টা করুন।',
  limit: 'আপনার AI ব্যাখ্যার দৈনিক সীমা শেষ হয়েছে।',
  login: 'AI সুবিধা ব্যবহার করতে লগইন করুন।',
  proAccess: 'এই সুবিধাটি ব্যবহার করতে আপনার সাবস্ক্রিপশন আপডেট করুন।',
}

export function mapAIExplanationError(error) {
  const status = error?.status
  const code = error?.code

  if (
    status === 401 ||
    code === 'not_authenticated' ||
    code === 'session_revoked' ||
    code === 'token_invalid' ||
    code === 'token_expired'
  ) {
    return {
      status: 'login_required',
      message: AI_MESSAGES.login,
    }
  }

  if (code === 'entitlement_limit_reached' || status === 429) {
    return {
      status: 'limit_reached',
      message: AI_MESSAGES.limit,
    }
  }

  if (code === 'entitlement_disabled') {
    return {
      status: 'entitlement_denied',
      message: AI_MESSAGES.proAccess,
    }
  }

  return {
    status: 'error',
    message: AI_MESSAGES.error,
  }
}
