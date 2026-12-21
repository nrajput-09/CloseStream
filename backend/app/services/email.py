from __future__ import annotations

import asyncio
import smtplib
from email.message import EmailMessage
from typing import Protocol

from app.config import Settings
from app.core.logging import get_logger

logger = get_logger("email")


class EmailSender(Protocol):
    async def send_password_reset(self, to_email: str, reset_url: str) -> None: ...


class ConsoleEmailSender:
    async def send_password_reset(self, to_email: str, reset_url: str) -> None:
        logger.info(
            "email_password_reset_queued", recipient=to_email, reset_host=reset_url.split("?")[0]
        )


class SmtpEmailSender:
    def __init__(self, settings: Settings) -> None:
        self._settings = settings

    async def send_password_reset(self, to_email: str, reset_url: str) -> None:
        await asyncio.to_thread(self._send_sync, to_email, reset_url)

    def _send_sync(self, to_email: str, reset_url: str) -> None:
        msg = EmailMessage()
        msg["Subject"] = "Reset your CloseStream password"
        msg["From"] = self._settings.email_from
        msg["To"] = to_email
        msg.set_content(
            "We received a request to reset your CloseStream password.\n\n"
            f"Reset link: {reset_url}\n\n"
            "If you did not request this, you can safely ignore this email."
        )
        with smtplib.SMTP(self._settings.smtp_host, self._settings.smtp_port, timeout=10) as smtp:
            smtp.starttls()
            if self._settings.smtp_user:
                smtp.login(self._settings.smtp_user, self._settings.smtp_password)
            smtp.send_message(msg)


def get_email_sender(settings: Settings) -> EmailSender:
    if settings.email_backend == "smtp" and settings.smtp_host:
        return SmtpEmailSender(settings)
    return ConsoleEmailSender()
