import logging

import httpx

from app.core.config import settings

log = logging.getLogger("uvicorn.error")  # so messages show up in the server logs


async def send_email(to: str, subject: str, body: str) -> None:
    if not settings.resend_api_key:
        if settings.app_url.startswith("http://localhost"):
            # development only: show the email, including its reset link, in the terminal
            log.warning("Email is not configured, so this message was NOT sent.\nTo: %s\nSubject: %s\n\n%s", to, subject, body)
        else:
            # never print reset links into production logs
            log.error("RESEND_API_KEY is not set, so the email to %s was not sent.", to)
        return

    try:
        async with httpx.AsyncClient(timeout=15) as client:
            res = await client.post(
                "https://api.resend.com/emails",
                headers={"Authorization": f"Bearer {settings.resend_api_key}"},
                json={"from": settings.mail_from, "to": [to], "subject": subject, "text": body},
            )
        if res.status_code >= 300:
            log.error("Resend refused the email to %s (%s): %s", to, res.status_code, res.text[:300])
    except Exception:
        log.exception("Could not send an email to %s", to)  # never let a mail problem break the request