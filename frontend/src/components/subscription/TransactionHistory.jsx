import { Loader2, ReceiptText } from 'lucide-react'
import {
  formatBillingCycleLabel,
  formatMoney,
  formatSubscriptionDate,
  getTransactionStatusMeta,
} from '../../utils/subscriptionFormat.js'

export default function TransactionHistory({
  transactions = [],
  isLoading = false,
  errorMessage = '',
}) {
  return (
    <div
      id="transactions"
      className="scroll-mt-20 rounded-2xl border border-app-border bg-app-surface p-5 shadow-xs sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-forest/10 text-brand-forest">
            <ReceiptText className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-base font-bold text-app-text">
              লেনদেনের ইতিহাস ও রসিদ
            </h2>
            <p className="mt-0.5 text-xs text-app-muted">
              আপনার সকল সাবস্ক্রিপশন ক্রয় ও পেমেন্ট সংক্রান্ত লেনদেনের বিবরণ।
            </p>
          </div>
        </div>
      </div>

      {isLoading ? (
        <div className="mt-4 flex items-center gap-2 text-xs text-app-muted">
          <Loader2 className="h-4 w-4 animate-spin text-brand-forest" aria-hidden="true" />
          <span>লেনদেনের তালিকা লোড হচ্ছে...</span>
        </div>
      ) : errorMessage ? (
        <div className="mt-4 rounded-xl border border-app-error/30 bg-red-50 p-3.5 text-xs text-app-error">
          {errorMessage}
        </div>
      ) : transactions.length === 0 ? (
        <div className="mt-4 rounded-xl border border-dashed border-app-border bg-app-bg p-5 text-center text-xs text-app-muted">
          এখনও কোনো সাবস্ক্রিপশন লেনদেন নেই।
        </div>
      ) : (
        <div className="mt-4 space-y-2.5">
          {transactions.map((tx) => {
            const statusMeta = getTransactionStatusMeta(tx.status)
            return (
              <div
                key={tx.id}
                className="flex flex-col gap-2.5 rounded-xl border border-app-border bg-app-bg p-3.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-app-text">
                      {tx.plan_code} — {formatBillingCycleLabel(tx.billing_cycle)}
                    </span>
                    <span
                      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${statusMeta.badgeClass}`}
                    >
                      {statusMeta.label}
                    </span>
                  </div>
                  <p className="text-xs text-app-muted">
                    তারিখ: {formatSubscriptionDate(tx.created_at)} • রসিদ নম্বর:{' '}
                    <span className="font-mono text-[11px] text-app-text">
                      {tx.transaction_reference}
                    </span>
                  </p>
                </div>

                <div className="text-left sm:text-right">
                  <p className="text-sm font-bold text-brand-forest">
                    {formatMoney(tx.amount, tx.currency)}
                  </p>
                  <p className="text-[11px] text-app-muted">
                    মাধ্যম: কার্ড পেমেন্ট ({tx.currency})
                  </p>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
