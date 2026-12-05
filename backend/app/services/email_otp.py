"""
PawDerm AI - Dịch vụ Xác thực Gmail bằng mã OTP

Cách chứng minh một địa chỉ Gmail là CÓ THẬT và THUỘC VỀ người đăng ký:
  1. Kiểm tra định dạng phải là ...@gmail.com
  2. Gửi mã OTP 6 số tới hộp thư đó qua máy chủ SMTP của Google
  3. Chỉ khi người dùng nhập đúng mã (nghĩa là họ thực sự mở được hộp thư)
     thì hệ thống mới cấp "verification_token" để hoàn tất đăng ký.
  -> Gmail không tồn tại sẽ không bao giờ nhận được mã => không thể đăng ký.

Cấu hình trong backend/.env:
  SMTP_EMAIL=tai_khoan_gui@gmail.com
  SMTP_APP_PASSWORD=xxxx xxxx xxxx xxxx   (Mật khẩu ứng dụng 16 ký tự của Google)

Nếu chưa cấu hình SMTP, hệ thống chạy ở CHẾ ĐỘ DEV: mã OTP được in ra console backend.
"""

import os
import re
import secrets
import smtplib
import ssl
import threading
import time
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from typing import Dict, Any

# Quy tắc kiểm tra email hợp lệ (chấp nhận mọi tên miền: @dau.edu.vn, @gmail.com, @outlook.com, v.v.)
EMAIL_REGEX = re.compile(r"^[a-zA-Z0-9_.+-]+@[a-zA-Z0-9-]+\.[a-zA-Z0-9-.]+$")

OTP_TTL_SECONDS = 3 * 60          # Mã OTP hết hạn sau 3 phút (180 giây)
RESEND_COOLDOWN_SECONDS = 60      # Phải chờ 60 giây mới được gửi lại
MAX_VERIFY_ATTEMPTS = 5           # Tối đa 5 lần nhập sai
TOKEN_TTL_SECONDS = 15 * 60       # Token xác thực dùng để đăng ký có hạn 15 phút

_lock = threading.Lock()
_otp_store: Dict[str, Dict[str, Any]] = {}     # email -> {code, expires, attempts, sent_at}
_token_store: Dict[str, Dict[str, Any]] = {}   # token -> {email, expires}


def normalize_email(email: str) -> str:
    return (email or "").strip().lower()


def is_valid_gmail(email: str) -> bool:
    return bool(EMAIL_REGEX.match(normalize_email(email)))


def is_valid_email(email: str) -> bool:
    return bool(EMAIL_REGEX.match(normalize_email(email)))


from pathlib import Path
from dotenv import load_dotenv

def _load_env_if_needed():
    env_file = Path(__file__).resolve().parent.parent.parent / ".env"
    if env_file.exists():
        load_dotenv(env_file, override=False)
        if not os.getenv("SMTP_EMAIL"):
            load_dotenv(env_file, override=True)

def _brevo_configured() -> bool:
    """True nếu đã cấu hình Gmail API (OAuth2) - gửi qua HTTPS 443, không bị Railway chặn."""
    _load_env_if_needed()
    return bool(os.getenv("GMAIL_CLIENT_ID") and os.getenv("GMAIL_CLIENT_SECRET")
                and os.getenv("GMAIL_REFRESH_TOKEN") and os.getenv("SMTP_EMAIL"))


def _send_via_brevo(to_email: str, subject: str, html: str, text: str = "") -> None:
    """Gửi email qua Gmail API chính chủ Google (HTTPS) bằng refresh token OAuth2."""
    import base64
    import json as _json
    import urllib.parse
    import urllib.request
    import urllib.error
    # 1) Đổi refresh token lấy access token
    tok_req = urllib.request.Request(
        "https://oauth2.googleapis.com/token",
        data=urllib.parse.urlencode({
            "client_id": os.getenv("GMAIL_CLIENT_ID", "").strip(),
            "client_secret": os.getenv("GMAIL_CLIENT_SECRET", "").strip(),
            "refresh_token": os.getenv("GMAIL_REFRESH_TOKEN", "").strip(),
            "grant_type": "refresh_token",
        }).encode(), method="POST")
    try:
        with urllib.request.urlopen(tok_req, timeout=20) as r:
            access_token = _json.loads(r.read())["access_token"]
    except urllib.error.HTTPError as e:
        raise RuntimeError(f"Gmail OAuth HTTP {e.code}: {e.read().decode('utf-8', 'ignore')}")
    # 2) Tạo MIME và gửi
    sender = os.getenv("SMTP_EMAIL", "").strip()
    msg = MIMEMultipart("alternative")
    msg["Subject"] = subject
    msg["From"] = f"PawDerm AI <{sender}>"
    msg["To"] = to_email
    if text:
        msg.attach(MIMEText(text, "plain", "utf-8"))
    msg.attach(MIMEText(html, "html", "utf-8"))
    raw = base64.urlsafe_b64encode(msg.as_bytes()).decode()
    send_req = urllib.request.Request(
        "https://gmail.googleapis.com/gmail/v1/users/me/messages/send",
        data=_json.dumps({"raw": raw}).encode(),
        headers={"Authorization": f"Bearer {access_token}", "Content-Type": "application/json"},
        method="POST")
    try:
        with urllib.request.urlopen(send_req, timeout=20) as r:
            r.read()
    except urllib.error.HTTPError as e:
        raise RuntimeError(f"Gmail API HTTP {e.code}: {e.read().decode('utf-8', 'ignore')}")

def _smtp_configured() -> bool:
    _load_env_if_needed()
    return _brevo_configured() or bool(os.getenv("SMTP_EMAIL") and os.getenv("SMTP_APP_PASSWORD"))


def _build_email_html(code: str) -> str:
    return f"""
    <div style="font-family:Arial,sans-serif;max-width:480px;margin:auto;padding:24px;
                border-radius:16px;background:#fff7ed;border:1px solid #fed7aa">
      <h2 style="color:#ea580c;margin:0 0 8px">🐾 PawDerm AI</h2>
      <p style="color:#334155">Mã xác thực Gmail để hoàn tất đăng ký tài khoản của bạn là:</p>
      <div style="font-size:34px;font-weight:bold;letter-spacing:10px;color:#0f172a;
                  background:#fff;border-radius:12px;padding:16px;text-align:center">{code}</div>
      <p style="color:#64748b;font-size:13px">Mã có hiệu lực trong 3 phút.
         Nếu bạn không yêu cầu đăng ký, vui lòng bỏ qua email này.</p>
    </div>
    """


def _send_via_smtp(to_email: str, code: str) -> None:
    _load_env_if_needed()
    if _brevo_configured():
        _send_via_brevo(to_email, f"[PawDerm AI] Mã xác thực đăng ký: {code}", _build_email_html(code),
                        f"Mã xác thực PawDerm AI của bạn là: {code} (hiệu lực 3 phút)")
        return
    sender = os.getenv("SMTP_EMAIL", "").strip()
    app_password = os.getenv("SMTP_APP_PASSWORD", "").replace(" ", "").strip()

    msg = MIMEMultipart("alternative")
    msg["Subject"] = f"[PawDerm AI] Mã xác thực đăng ký: {code}"
    msg["From"] = f"PawDerm AI <{sender}>"
    msg["To"] = to_email
    msg.attach(MIMEText(f"Mã xác thực PawDerm AI của bạn là: {code} (hiệu lực 3 phút)", "plain", "utf-8"))
    msg.attach(MIMEText(_build_email_html(code), "html", "utf-8"))

    context = ssl.create_default_context()
    # Kết nối cổng 587 STARTTLS (chuẩn Google SMTP)
    try:
        server = smtplib.SMTP("smtp.gmail.com", 587, timeout=15)
        server.ehlo()
        server.starttls(context=context)
        server.ehlo()
        server.login(sender, app_password)
        server.sendmail(sender, [to_email], msg.as_string())
        server.quit()
    except (smtplib.SMTPRecipientsRefused, smtplib.SMTPResponseException, smtplib.SMTPAuthenticationError):
        raise
    except Exception:
        # Fallback qua cổng SSL 465
        with smtplib.SMTP_SSL("smtp.gmail.com", 465, context=context, timeout=15) as server:
            server.login(sender, app_password)
            server.sendmail(sender, [to_email], msg.as_string())


def send_otp(email: str) -> Dict[str, Any]:
    """Sinh và gửi mã OTP tới Email. Trả về dict {success, message|error, ...}."""
    email = normalize_email(email)
    if not is_valid_email(email):
        return {"success": False, "error": "Địa chỉ Email không hợp lệ! (ví dụ: tenban@dau.edu.vn hoặc tenban@gmail.com)"}

    now = time.time()
    with _lock:
        existing = _otp_store.get(email)
        if existing and now - existing["sent_at"] < RESEND_COOLDOWN_SECONDS:
            wait = int(RESEND_COOLDOWN_SECONDS - (now - existing["sent_at"]))
            return {"success": False, "error": f"Vui lòng chờ {wait} giây trước khi gửi lại mã.", "retry_after": wait}

    code = f"{secrets.randbelow(1_000_000):06d}"

    if _smtp_configured():
        try:
            _send_via_smtp(email, code)
        except smtplib.SMTPRecipientsRefused:
            return {"success": False, "error": "Máy chủ thư phản hồi: địa chỉ email này không tồn tại!"}
        except smtplib.SMTPResponseException as e_resp:
            err_msg = str(e_resp)
            if e_resp.smtp_code == 550 or "5.1.1" in err_msg or "does not exist" in err_msg.lower():
                return {"success": False, "error": "Máy chủ thư phản hồi: địa chỉ email này không tồn tại!"}
            print(f"[SMTP ERROR] Code {e_resp.smtp_code}: {err_msg}")
            return {"success": False, "error": "Lỗi từ máy chủ gửi email."}
        except smtplib.SMTPAuthenticationError:
            print("[SMTP ERROR] Sai SMTP_EMAIL hoac SMTP_APP_PASSWORD trong .env")
            return {"success": False, "error": "Máy chủ email chưa được cấu hình đúng. Vui lòng liên hệ quản trị viên."}
        except Exception as e:
            err_text = str(e)
            if "550" in err_text or "does not exist" in err_text.lower():
                return {"success": False, "error": "Google phản hồi: địa chỉ Gmail này không tồn tại trên Google!"}
            print(f"[EMAIL ERROR] Loi gui email OTP: {e}")
            return {"success": False, "error": "Không gửi được email xác thực, vui lòng thử lại sau."}
        dev_mode = False
    else:
        print(f"\n[DEV MODE - OTP]: Ma xac thuc cho {email} la: {code}\n")
        dev_mode = True

    with _lock:
        _otp_store[email] = {
            "code": code,
            "expires": now + OTP_TTL_SECONDS,
            "attempts": 0,
            "sent_at": now,
        }

    return {
        "success": True,
        "message": f"Đã gửi mã xác thực 6 số tới {email}. Vui lòng kiểm tra hộp thư (cả mục Spam).",
        "expires_in": OTP_TTL_SECONDS,
        "resend_after": RESEND_COOLDOWN_SECONDS,
        "dev_mode": dev_mode,
    }


def verify_otp(email: str, code: str) -> Dict[str, Any]:
    """Kiểm tra mã OTP. Đúng -> cấp verification_token dùng một lần cho bước đăng ký."""
    email = normalize_email(email)
    code = (code or "").strip()
    now = time.time()

    with _lock:
        entry = _otp_store.get(email)
        if not entry:
            return {"success": False, "error": "Bạn chưa yêu cầu mã hoặc mã đã hết hạn. Hãy bấm 'Gửi mã'."}
        if now > entry["expires"]:
            _otp_store.pop(email, None)
            return {"success": False, "error": "Mã xác thực đã hết hạn. Vui lòng gửi lại mã mới."}
        if entry["attempts"] >= MAX_VERIFY_ATTEMPTS:
            _otp_store.pop(email, None)
            return {"success": False, "error": "Bạn đã nhập sai quá nhiều lần. Vui lòng gửi lại mã mới."}

        if not secrets.compare_digest(entry["code"], code):
            entry["attempts"] += 1
            left = MAX_VERIFY_ATTEMPTS - entry["attempts"]
            return {"success": False, "error": f"Mã xác thực không đúng! Còn {left} lần thử."}

        _otp_store.pop(email, None)
        token = secrets.token_urlsafe(32)
        _token_store[token] = {"email": email, "expires": now + TOKEN_TTL_SECONDS}

    return {"success": True, "verification_token": token, "message": "Xác thực Gmail thành công! ✅"}


def consume_verification_token(email: str, token: str) -> bool:
    """Dùng token (một lần) khi đăng ký. Trả về True nếu token hợp lệ và khớp email."""
    email = normalize_email(email)
    with _lock:
        entry = _token_store.get(token or "")
        if not entry:
            return False
        if entry["email"] != email or time.time() > entry["expires"]:
            return False
        _token_store.pop(token, None)
        return True


def peek_verification_token(email: str, token: str) -> bool:
    """Kiểm tra token mà không tiêu thụ (dùng để validate trước khi ghi DB)."""
    email = normalize_email(email)
    with _lock:
        entry = _token_store.get(token or "")
        return bool(entry and entry["email"] == email and time.time() <= entry["expires"])


def send_custom_email(
    to_email: str,
    subject: str,
    html_content: str,
    plain_content: str = ""
) -> Dict[str, Any]:
    """Gửi email tùy biến (HTML và plain text) qua SMTP Google tới bất kỳ địa chỉ email nào."""
    to_email = normalize_email(to_email)
    if not is_valid_email(to_email):
        return {"success": False, "error": f"Địa chỉ email '{to_email}' không hợp lệ!"}

    _load_env_if_needed()
    if not _smtp_configured():
        print(f"\n[DEV MODE - CUSTOM EMAIL]: Gửi tới {to_email} | Tiêu đề: {subject}\n{plain_content or html_content}\n")
        return {"success": True, "message": f"Chế độ DEV: Email đã được ghi nhận tới {to_email}", "dev_mode": True}

    if _brevo_configured():
        try:
            _send_via_brevo(to_email, subject, html_content, plain_content)
            return {"success": True, "message": f"Đã gửi email thành công tới {to_email}!", "dev_mode": False}
        except Exception as e:
            print(f"[GMAIL API ERROR] {e}")
            return {"success": False, "error": f"Lỗi gửi email: {e}"}

    sender = os.getenv("SMTP_EMAIL", "").strip()
    app_password = os.getenv("SMTP_APP_PASSWORD", "").replace(" ", "").strip()

    msg = MIMEMultipart("alternative")
    msg["Subject"] = subject
    msg["From"] = f"PawDerm AI <{sender}>"
    msg["To"] = to_email

    if plain_content:
        msg.attach(MIMEText(plain_content, "plain", "utf-8"))
    msg.attach(MIMEText(html_content, "html", "utf-8"))

    context = ssl.create_default_context()
    try:
        server = smtplib.SMTP("smtp.gmail.com", 587, timeout=15)
        server.ehlo()
        server.starttls(context=context)
        server.ehlo()
        server.login(sender, app_password)
        server.sendmail(sender, [to_email], msg.as_string())
        server.quit()
        return {"success": True, "message": f"Đã gửi email thành công tới {to_email}!", "dev_mode": False}
    except Exception as e1:
        try:
            with smtplib.SMTP_SSL("smtp.gmail.com", 465, context=context, timeout=15) as server:
                server.login(sender, app_password)
                server.sendmail(sender, [to_email], msg.as_string())
            return {"success": True, "message": f"Đã gửi email thành công tới {to_email}!", "dev_mode": False}
        except Exception as e2:
            print(f"[SMTP ERROR] Không thể gửi email: {e2}")
            return {"success": False, "error": f"Lỗi gửi email: {str(e2)}"}


def send_doctor_welcome_email(
    to_email: str,
    doctor_name: str,
    username: str,
    password: str = "",
    specialty: str = "Da liễu và Ký sinh trùng thú y",
    clinic_name: str = "Bệnh viện Thú Y PawDerm Đà Nẵng",
    login_url: str = ""
) -> Dict[str, Any]:
    """Gửi thư chào mừng và thông tin tài khoản khi Quản trị viên cấp quyền cho Bác sĩ."""
    login_url = (login_url or os.getenv("FRONTEND_URL") or "https://do-an-tot-nghiep-paw-derm-ai.vercel.app").strip()
    subject = f"🩺 [PawDerm AI] Thông báo cấp tài khoản Bác sĩ Thú Y: {doctor_name}"
    
    pw_html = f"""
      <div style="background:#fff;border-radius:10px;padding:14px 18px;margin:16px 0;border-left:4px solid #ea580c;box-shadow:0 1px 3px rgba(0,0,0,0.05)">
        <p style="margin:6px 0"><strong>Tên đăng nhập:</strong> <code style="color:#ea580c;font-size:15px;background:#fef3c7;padding:2px 8px;border-radius:4px">@{username}</code></p>
        <p style="margin:6px 0"><strong>Mật khẩu khởi tạo:</strong> <code style="background:#f1f5f9;padding:2px 8px;border-radius:4px;font-size:15px;font-weight:bold">{password if password else '(Giữ nguyên mật khẩu hiện tại)'}</code></p>
        <p style="margin:6px 0"><strong>Chuyên khoa:</strong> {specialty or 'Da liễu và Ký sinh trùng thú y'}</p>
        <p style="margin:6px 0"><strong>Đơn vị công tác:</strong> {clinic_name or 'Bệnh viện Thú Y PawDerm Đà Nẵng'}</p>
      </div>
    """
    
    html = f"""
    <div style="font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif;max-width:560px;margin:auto;padding:28px;
                border-radius:16px;background:#f8fafc;border:1px solid #e2e8f0;color:#1e293b">
      <div style="text-align:center;margin-bottom:20px">
        <h2 style="color:#ea580c;margin:0">🐾 PAWDERM AI CLINICAL PORTAL</h2>
        <p style="color:#64748b;font-size:14px;margin:4px 0">Hệ Thống Chẩn Đoán và Quản Lý Bệnh Ngoài Da Thú Cưng</p>
      </div>
      
      <p>Kính gửi <strong>{doctor_name}</strong>,</p>
      <p>Ban Quản Trị hệ thống <strong>PawDerm AI</strong> trân trọng thông báo tài khoản Bác sĩ chuyên khoa của Quý Bác sĩ đã được cấp và kích hoạt thành công trên cổng hội chẩn y khoa.</p>
      
      {pw_html}
      
      <div style="text-align:center;margin:24px 0">
        <a href="{login_url}" style="display:inline-block;background:#ea580c;color:#ffffff;text-decoration:none;font-weight:bold;padding:12px 28px;border-radius:30px;font-size:15px;box-shadow:0 4px 6px -1px rgba(234,88,12,0.3)">
          Truy Cập Cổng Hội Chẩn Bác Sĩ ➔
        </a>
      </div>
      
      <p style="font-size:13px;color:#64748b;line-height:1.5">
        * Vì lý do an toàn bảo mật, Quý Bác sĩ vui lòng đăng nhập và có thể đổi lại mật khẩu tại giao diện hệ thống.
      </p>
      <hr style="border:none;border-top:1px solid #e2e8f0;margin:20px 0" />
      <p style="font-size:12px;color:#94a3b8;text-align:center">
        Email tự động từ Hệ thống PawDerm AI - Đại học Kiến trúc Đà Nẵng (DAU).
      </p>
    </div>
    """
    plain = f"Tài khoản Bác sĩ PawDerm AI:\nTên đăng nhập: @{username}\nMật khẩu: {password}\nTruy cập: {login_url}"
    return send_custom_email(to_email, subject, html, plain)


def send_doctor_notice_email(
    to_email: str,
    doctor_name: str,
    subject: str,
    message_content: str
) -> Dict[str, Any]:
    """Gửi thông báo / thông điệp tùy chỉnh từ Admin tới Bác sĩ."""
    full_subject = f"[PawDerm AI] {subject}"
    html = f"""
    <div style="font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif;max-width:560px;margin:auto;padding:28px;
                border-radius:16px;background:#f8fafc;border:1px solid #e2e8f0;color:#1e293b">
      <div style="text-align:center;margin-bottom:20px">
        <h2 style="color:#ea580c;margin:0">🐾 PAWDERM AI CLINICAL PORTAL</h2>
        <p style="color:#64748b;font-size:14px;margin:4px 0">Thông Báo Từ Ban Quản Trị Hệ Thống</p>
      </div>
      
      <p>Kính gửi <strong>{doctor_name}</strong>,</p>
      
      <div style="background:#ffffff;border-radius:12px;padding:20px;margin:16px 0;border:1px solid #e2e8f0;line-height:1.6;font-size:14px">
        {message_content.replace(chr(10), '<br />')}
      </div>
      
      <div style="text-align:center;margin:20px 0">
        <a href="{os.getenv('FRONTEND_URL', 'https://do-an-tot-nghiep-paw-derm-ai.vercel.app')}" style="display:inline-block;background:#0284c7;color:#ffffff;text-decoration:none;font-weight:bold;padding:10px 24px;border-radius:24px;font-size:14px">
          Mở Cổng Quản Lý PawDerm AI
        </a>
      </div>
      
      <hr style="border:none;border-top:1px solid #e2e8f0;margin:20px 0" />
      <p style="font-size:12px;color:#94a3b8;text-align:center">
        Email từ Ban Quản Trị PawDerm AI - Mọi ý kiến phản hồi xin gửi về email này.
      </p>
    </div>
    """
    return send_custom_email(to_email, full_subject, html, message_content)

