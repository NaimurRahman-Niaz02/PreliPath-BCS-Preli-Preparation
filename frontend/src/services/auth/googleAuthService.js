import { AUTH_STATUS, AuthServiceError } from './authAdapter.js'

const GOOGLE_GIS_SCRIPT_SRC = 'https://accounts.google.com/gsi/client'
let gisLoadPromise = null

export function getGoogleClientId() {
  const rawId = import.meta.env?.VITE_GOOGLE_CLIENT_ID
  return typeof rawId === 'string' && rawId.trim() !== '' ? rawId.trim() : null
}

export function isGoogleAuthConfigured() {
  return Boolean(getGoogleClientId())
}

function loadGoogleIdentityScript() {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Browser environment required'))
  }
  if (window.google?.accounts?.id) {
    return Promise.resolve(window.google)
  }
  if (gisLoadPromise) {
    return gisLoadPromise
  }

  gisLoadPromise = new Promise((resolve, reject) => {
    const existingScript = document.querySelector(
      `script[src="${GOOGLE_GIS_SCRIPT_SRC}"]`
    )
    if (existingScript) {
      existingScript.addEventListener('load', () => resolve(window.google))
      existingScript.addEventListener('error', () =>
        reject(new Error('Google Identity Services script failed to load'))
      )
      return
    }

    const script = document.createElement('script')
    script.src = GOOGLE_GIS_SCRIPT_SRC
    script.async = true
    script.defer = true
    script.onload = () => {
      if (window.google?.accounts?.id) {
        resolve(window.google)
      } else {
        reject(new Error('Google Identity Services unavailable'))
      }
    }
    script.onerror = () => {
      gisLoadPromise = null
      reject(new Error('Google Identity Services script failed to load'))
    }
    document.head.appendChild(script)
  })

  return gisLoadPromise
}

export async function renderGoogleSignInButton(containerElement, onIdToken, onError) {
  const clientId = getGoogleClientId()
  if (!clientId) {
    return { configured: false }
  }

  try {
    const google = await loadGoogleIdentityScript()
    if (!containerElement) {
      return { configured: true }
    }

    containerElement.innerHTML = ''
    google.accounts.id.initialize({
      client_id: clientId,
      callback: (response) => {
        if (response?.credential) {
          onIdToken(response.credential)
        } else {
          onError(
            new AuthServiceError('Google থেকে বৈধ পরিচয় টোকেন পাওয়া যায়নি।', {
              code: AUTH_STATUS.INTEGRATION_ERROR,
            })
          )
        }
      },
      ux_mode: 'popup',
    })

    google.accounts.id.renderButton(containerElement, {
      theme: 'outline',
      size: 'large',
      width: Math.min(containerElement.offsetWidth || 340, 400),
      text: 'continue_with',
      locale: 'bn',
    })

    return { configured: true }
  } catch (error) {
    onError(
      new AuthServiceError(
        'Google সাইন-ইন সেবা লোড করা যায়নি। অনুগ্রহ করে পরে আবার চেষ্টা করুন।',
        {
          code: AUTH_STATUS.INTEGRATION_ERROR,
          details: error instanceof Error ? error.message : String(error),
        }
      )
    )
    return { configured: true, failed: true }
  }
}
