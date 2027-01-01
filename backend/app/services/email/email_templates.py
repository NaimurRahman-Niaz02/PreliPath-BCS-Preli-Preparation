"""Responsive Bangla HTML and plain-text email templates for PreliPath."""

from html import escape


def _wrap_html_layout(*, title: str, body_html: str) -> str:
    return f"""<!doctype html>
<html lang="bn">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>{escape(title)}</title>
  </head>
  <body style="margin:0;padding:0;background-color:#F8F9F5;font-family:'Hind Siliguri',Arial,sans-serif;color:#202C28;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#F8F9F5;padding:24px 12px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background-color:#FFFFFF;border:1px solid #E3E8E2;border-radius:16px;overflow:hidden;">
            <tr>
              <td style="background-color:#4B1426;padding:22px 24px;border-bottom:4px solid #558467;">
                <span style="display:inline-block;font-size:22px;font-weight:700;color:#FFFFFF;letter-spacing:0.2px;">PreliPath</span>
                <p style="margin:4px 0 0;font-size:13px;color:#EFEABB;">বিসিএস প্রস্তুতির সঠিক পথ</p>
              </td>
            </tr>
            <tr>
              <td style="padding:24px;">
                {body_html}
              </td>
            </tr>
            <tr>
              <td style="background-color:#F8F9F5;padding:14px 24px;border-top:1px solid #E3E8E2;font-size:12px;color:#68756E;">
                PreliPath — BCS Preliminary Preparation Platform
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>"""


def render_verification_email(
    *,
    full_name: str,
    verification_url: str,
    expire_hours: int,
) -> tuple[str, str, str]:
    """Return (subject, html_content, text_content) for registration verification."""
    subject = "PreliPath অ্যাকাউন্ট যাচাই করুন"
    safe_name = escape(full_name)
    safe_url = escape(verification_url)

    body_html = f"""
      <h1 style="margin:0 0 12px;font-size:20px;color:#17433F;">স্বাগতম, {safe_name}!</h1>
      <p style="margin:0 0 18px;font-size:15px;line-height:1.7;color:#202C28;">
        PreliPath-এ যোগ দেওয়ার জন্য ধন্যবাদ। আপনার নিবন্ধন সম্পন্ন করতে নিচের বোতামে ক্লিক করে ইমেইল ঠিকানা যাচাই করুন।
      </p>
      <p style="margin:24px 0;">
        <a href="{safe_url}" style="display:inline-block;background-color:#17433F;color:#FFFFFF;text-decoration:none;font-weight:600;font-size:15px;padding:12px 24px;border-radius:10px;">
          ইমেইল যাচাই করুন
        </a>
      </p>
      <p style="margin:0 0 12px;font-size:13px;line-height:1.6;color:#68756E;">
        এই লিংকটি আগামী <strong>{expire_hours} ঘণ্টা</strong> কার্যকর থাকবে।
      </p>
      <p style="margin:0 0 12px;font-size:12px;line-height:1.6;color:#68756E;word-break:break-all;">
        বোতামে কাজ না করলে নিচের লিংকটি ব্রাউজারে খুলুন:<br />
        <a href="{safe_url}" style="color:#4B1426;">{safe_url}</a>
      </p>
      <p style="margin:16px 0 0;font-size:12px;line-height:1.6;color:#68756E;border-top:1px solid #E3E8E2;padding-top:14px;">
        আপনি যদি PreliPath-এ অ্যাকাউন্ট তৈরি করার অনুরোধ না করে থাকেন, তবে অনুগ্রহ করে এই ইমেইলটি উপেক্ষা করুন।
      </p>
    """

    html_content = _wrap_html_layout(title=subject, body_html=body_html)
    text_content = (
        f"স্বাগতম, {full_name}!\n\n"
        "PreliPath-এ যোগ দেওয়ার জন্য ধন্যবাদ। আপনার নিবন্ধন সম্পন্ন করতে নিচের লিংকে ক্লিক করে ইমেইল ঠিকানা যাচাই করুন:\n"
        f"{verification_url}\n\n"
        f"এই লিংকটি আগামী {expire_hours} ঘণ্টা কার্যকর থাকবে।\n"
        "আপনি যদি এই অনুরোধ না করে থাকেন, তবে এই ইমেইলটি উপেক্ষা করুন।"
    )
    return subject, html_content, text_content


def render_password_reset_email(
    *,
    full_name: str,
    reset_url: str,
    expire_minutes: int,
) -> tuple[str, str, str]:
    """Return (subject, html_content, text_content) for password recovery."""
    subject = "PreliPath পাসওয়ার্ড পরিবর্তন করুন"
    safe_name = escape(full_name)
    safe_url = escape(reset_url)

    body_html = f"""
      <h1 style="margin:0 0 12px;font-size:20px;color:#4B1426;">হ্যালো, {safe_name}</h1>
      <p style="margin:0 0 18px;font-size:15px;line-height:1.7;color:#202C28;">
        আপনার PreliPath অ্যাকাউন্টের পাসওয়ার্ড পরিবর্তনের অনুরোধ পাওয়া গেছে। নতুন পাসওয়ার্ড সেট করতে নিচের লিংকে ক্লিক করুন।
      </p>
      <p style="margin:24px 0;">
        <a href="{safe_url}" style="display:inline-block;background-color:#4B1426;color:#FFFFFF;text-decoration:none;font-weight:600;font-size:15px;padding:12px 24px;border-radius:10px;">
          নতুন পাসওয়ার্ড তৈরি করুন
        </a>
      </p>
      <p style="margin:0 0 12px;font-size:13px;line-height:1.6;color:#68756E;">
        নিরাপত্তার স্বার্থে এই লিংকটি <strong>{expire_minutes} মিনিট</strong> পর্যন্ত এবং একবার মাত্র ব্যবহারযোগ্য।
      </p>
      <p style="margin:0 0 12px;font-size:12px;line-height:1.6;color:#68756E;word-break:break-all;">
        বোতামে কাজ না করলে নিচের লিংকটি ব্রাউজারে খুলুন:<br />
        <a href="{safe_url}" style="color:#17433F;">{safe_url}</a>
      </p>
      <p style="margin:16px 0 0;font-size:12px;line-height:1.6;color:#68756E;border-top:1px solid #E3E8E2;padding-top:14px;">
        আপনি যদি পাসওয়ার্ড পরিবর্তনের অনুরোধ না করে থাকেন, তবে অনুগ্রহ করে এই ইমেইলটি উপেক্ষা করুন।
      </p>
    """

    html_content = _wrap_html_layout(title=subject, body_html=body_html)
    text_content = (
        f"হ্যালো, {full_name}\n\n"
        "আপনার PreliPath অ্যাকাউন্টের পাসওয়ার্ড পরিবর্তনের অনুরোধ পাওয়া গেছে। নতুন পাসওয়ার্ড সেট করতে নিচের লিংকে ক্লিক করুন:\n"
        f"{reset_url}\n\n"
        f"এই লিংকটি আগামী {expire_minutes} মিনিট পর্যন্ত কার্যকর এবং একবার ব্যবহারযোগ্য।\n"
        "আপনি যদি এই অনুরোধ না করে থাকেন, তবে এই ইমেইলটি উপেক্ষা করুন।"
    )
    return subject, html_content, text_content
