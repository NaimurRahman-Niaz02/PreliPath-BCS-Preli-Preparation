import { useState } from 'react'
import { Eye, EyeOff } from 'lucide-react'

export default function PasswordField({
  id,
  name,
  label,
  value,
  onChange,
  placeholder = 'আপনার পাসওয়ার্ড লিখুন',
  autoComplete = 'current-password',
  error = '',
  hint = '',
  disabled = false,
  required = true,
}) {
  const [visible, setVisible] = useState(false)
  const errorId = `${id}-error`
  const hintId = `${id}-hint`

  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium text-app-text">
        {label}
        {required && <span className="ml-1 text-app-error">*</span>}
      </label>

      <div className="relative">
        <input
          id={id}
          name={name || id}
          type={visible ? 'text' : 'password'}
          value={value}
          onChange={onChange}
          placeholder={placeholder}
          autoComplete={autoComplete}
          disabled={disabled}
          required={required}
          aria-invalid={Boolean(error)}
          aria-describedby={
            error ? errorId : hint ? hintId : undefined
          }
          className={`min-h-[46px] w-full rounded-xl border bg-app-surface py-2.5 pl-3.5 pr-11 text-base text-app-text placeholder:text-app-muted/70 transition focus:outline-none focus:ring-2 disabled:cursor-not-allowed disabled:bg-app-bg ${
            error
              ? 'border-app-error focus:border-app-error focus:ring-app-error/20'
              : 'border-app-border focus:border-brand-forest focus:ring-brand-forest/20'
          }`}
        />

        <button
          type="button"
          onClick={() => setVisible((prev) => !prev)}
          disabled={disabled}
          aria-label={visible ? 'পাসওয়ার্ড লুকান' : 'পাসওয়ার্ড দেখুন'}
          className="absolute inset-y-0 right-0 flex w-11 cursor-pointer items-center justify-center rounded-r-xl text-app-muted transition hover:text-app-text focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-forest disabled:cursor-not-allowed"
        >
          {visible ? (
            <EyeOff className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Eye className="h-4 w-4" aria-hidden="true" />
          )}
        </button>
      </div>

      {hint && !error && (
        <p id={hintId} className="text-xs leading-relaxed text-app-muted">
          {hint}
        </p>
      )}

      {error && (
        <p id={errorId} className="text-xs font-medium text-app-error">
          {error}
        </p>
      )}
    </div>
  )
}
