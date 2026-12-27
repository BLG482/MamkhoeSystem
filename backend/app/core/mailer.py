from email.message import EmailMessage
from email.utils import formataddr
import html
import smtplib

from fastapi import HTTPException

from app.core.config import get_settings


def build_verification_email(
    to_email: str,
    display_name: str,
    code: str,
    purpose: str = "register",
) -> EmailMessage:
    settings = get_settings()
    sender_email = (settings.SMTP_FROM_EMAIL or settings.SMTP_USERNAME or "no-reply@mamkhoe.vn").strip()
    sender_name = (settings.SMTP_FROM_NAME or "Mầm Khỏe").strip()

    is_reset = purpose == "reset_password"
    subject = (
        "[Mầm Khỏe] Mã khôi phục mật khẩu"
        if is_reset
        else "[Mầm Khỏe] Mã xác minh đăng ký tài khoản"
    )
    heading = "Khôi phục mật khẩu tài khoản" if is_reset else "Xác minh địa chỉ email của bạn"
    intro = (
        "Bạn vừa yêu cầu đặt lại mật khẩu trên Mầm Khỏe. Hãy nhập mã bên dưới để tiếp tục:"
        if is_reset
        else "Cảm ơn bạn đã đăng ký tài khoản Mầm Khỏe. Hãy nhập mã 6 ký tự bên dưới để hoàn tất xác minh email:"
    )

    safe_name = html.escape(display_name or "bạn")
    safe_code = html.escape(code)

    text_body = (
        f"Xin chào {display_name or 'bạn'},\n\n"
        f"{intro}\n\n"
        f"Mã xác minh: {code}\n"
        "Mã có hiệu lực trong vòng 30 phút.\n\n"
        "Nếu bạn không thực hiện yêu cầu này, vui lòng bỏ qua email này.\n"
        "— Đội ngũ Mầm Khỏe"
    )

    html_body = f"""<!doctype html>
<html lang="vi">
  <body style="margin:0;padding:24px;background:#f3f7f4;font-family:'Segoe UI',Arial,sans-serif;color:#10281f;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:16px;border:1px solid #d6e2db;overflow:hidden;">
      <tr>
        <td style="background:#114b36;padding:22px 28px;color:#ffffff;">
          <strong style="font-size:20px;letter-spacing:-0.02em;">Mầm Khỏe</strong>
          <div style="font-size:12.5px;color:#eed86e;margin-top:4px;">Dinh dưỡng &amp; tập luyện cá nhân hóa</div>
        </td>
      </tr>
      <tr>
        <td style="padding:28px;">
          <h1 style="margin:0 0 12px;font-size:20px;color:#0a3123;">{heading}</h1>
          <p style="margin:0 0 10px;font-size:14.5px;line-height:1.6;color:#314d42;">Xin chào <b>{safe_name}</b>,</p>
          <p style="margin:0 0 20px;font-size:14.5px;line-height:1.6;color:#314d42;">{intro}</p>
          <div style="background:#e5efe9;border:1px dashed #114b36;border-radius:12px;padding:18px;text-align:center;margin-bottom:20px;">
            <span style="display:inline-block;font-size:30px;font-weight:800;letter-spacing:0.28em;color:#0a3123;">{safe_code}</span>
          </div>
          <p style="margin:0 0 6px;font-size:13px;color:#526c61;">Mã có hiệu lực trong vòng <b>30 phút</b>.</p>
          <p style="margin:0;font-size:13px;color:#526c61;">Nếu bạn không thực hiện yêu cầu này, hãy bỏ qua email này.</p>
        </td>
      </tr>
      <tr>
        <td style="padding:14px 28px;background:#f3f7f4;font-size:12px;color:#526c61;border-top:1px solid #d6e2db;">
          © 2026 Mầm Khỏe — Email tự động, vui lòng không trả lời trực tiếp.
        </td>
      </tr>
    </table>
  </body>
</html>"""

    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = formataddr((sender_name, sender_email))
    msg["To"] = to_email
    msg.set_content(text_body, subtype="plain", charset="utf-8")
    msg.add_alternative(html_body, subtype="html", charset="utf-8")
    return msg


def send_verification_email(
    to_email: str,
    display_name: str,
    code: str,
    purpose: str = "register",
) -> dict:
    settings = get_settings()
    if not settings.smtp_configured:
        return {"sent": False, "mode": "demo"}

    msg = build_verification_email(to_email, display_name, code, purpose=purpose)
    password = settings.SMTP_PASSWORD.replace(" ", "")
    host = settings.SMTP_HOST.strip()
    port = int(settings.SMTP_PORT)

    try:
        if port == 465:
            with smtplib.SMTP_SSL(host, port, timeout=15) as server:
                server.login(settings.SMTP_USERNAME.strip(), password)
                server.send_message(msg)
        else:
            with smtplib.SMTP(host, port, timeout=15) as server:
                server.ehlo()
                if settings.SMTP_USE_TLS:
                    server.starttls()
                    server.ehlo()
                server.login(settings.SMTP_USERNAME.strip(), password)
                server.send_message(msg)
    except (smtplib.SMTPException, OSError) as exc:
        raise HTTPException(
            status_code=502,
            detail=(
                "Không gửi được email xác minh qua Gmail SMTP. "
                "Vui lòng kiểm tra cấu hình SMTP_USERNAME và Gmail App Password."
            ),
        ) from exc

    return {"sent": True, "mode": "smtp"}
