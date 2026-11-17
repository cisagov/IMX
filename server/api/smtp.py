import time
from email.message import EmailMessage

import aiosmtplib

from logger import log_smtp
from startup.env import get_settings


async def send_email(to: str, subject: str, body: str):
    app_settings = get_settings()

    msg = EmailMessage()
    msg["From"] = app_settings.smtp_from
    msg["To"] = to
    msg["Subject"] = subject
    msg.set_content(body)

    start_time: float = time.perf_counter()
    status_code: int = 0
    message: str = ""

    try:
        smtp_opts: dict = {
            "hostname": app_settings.smtp_host,
            "port": app_settings.smtp_port,
            "start_tls": app_settings.smtp_ssl,
        }

        if app_settings.smtp_user and app_settings.smtp_pass:
            smtp_opts["username"] = app_settings.smtp_user
            smtp_opts["password"] = app_settings.smtp_pass

        await aiosmtplib.send(msg, **smtp_opts)

        status_code = 200
    except Exception as exc:
        print(exc)
        status_code = 500
        message = str(exc)
    finally:
        duration: float = (time.perf_counter() - start_time) * 1000
        log_smtp(
            url=f"{app_settings.smtp_host}:{app_settings.smtp_port}",
            status_code=status_code,
            duration_ms=duration,
            message=message,
        )
