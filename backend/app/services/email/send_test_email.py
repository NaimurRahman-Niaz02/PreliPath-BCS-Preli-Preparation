"""Manual smoke-test script for verifying AgentMail inbox access and email delivery."""

import argparse
import sys

from app.services.email.agentmail_client import EmailDeliveryError, agentmail_client


def main() -> int:
    """Verify the configured AgentMail inbox and optionally send one manual smoke-test email."""
    parser = argparse.ArgumentParser(
        description="Verify AgentMail inbox connectivity and send a manual smoke-test email."
    )
    parser.add_argument(
        "--to",
        default=None,
        help="Recipient email address you control for the manual smoke test.",
    )
    parser.add_argument(
        "--verify-only",
        action="store_true",
        help="Only verify that the configured AgentMail inbox is accessible without sending an email.",
    )
    args = parser.parse_args()

    try:
        inbox = agentmail_client.verify_inbox()
        print(
            "AgentMail inbox verified:",
            f"inbox_id={inbox.inbox_id},",
            f"email={inbox.email},",
            f"status={inbox.status}",
        )

        if args.verify_only:
            return 0

        if not args.to:
            print(
                "Provide --to <your_email@example.com> to send a manual smoke-test email (or use --verify-only).",
                file=sys.stderr,
            )
            return 1

        result = agentmail_client.send_transactional_email(
            to_email=args.to,
            subject="PreliPath AgentMail Integration Test",
            html_content=(
                "<p>This is a manual <strong>PreliPath</strong> transactional email "
                "smoke test sent via AgentMail.</p>"
            ),
            text_content=(
                "This is a manual PreliPath transactional email smoke test sent via AgentMail."
            ),
        )
    except EmailDeliveryError as exc:
        print(f"AgentMail smoke test failed: {exc}", file=sys.stderr)
        return 1

    print(
        f"AgentMail accepted test email to {args.to}: provider={result.provider}, "
        f"inbox_id={result.inbox_id}, message_id={result.message_id}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
