"""Lấy GMAIL_REFRESH_TOKEN cho Gmail API (chạy 1 lần trên máy cá nhân).

Cách dùng:
    python backend/scripts/get_gmail_refresh_token.py <CLIENT_ID> <CLIENT_SECRET>
Trình duyệt sẽ mở -> đăng nhập đúng Gmail dùng để gửi -> Cho phép.
"""
import http.server
import json
import sys
import urllib.parse
import urllib.request
import webbrowser

PORT = 8765
REDIRECT = f"http://localhost:{PORT}"
SCOPE = "https://www.googleapis.com/auth/gmail.send"

client_id, client_secret = sys.argv[1], sys.argv[2]
auth_url = "https://accounts.google.com/o/oauth2/v2/auth?" + urllib.parse.urlencode({
    "client_id": client_id, "redirect_uri": REDIRECT, "response_type": "code",
    "scope": SCOPE, "access_type": "offline", "prompt": "consent",
})
code_holder = {}


class H(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        q = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
        code_holder["code"] = q.get("code", [""])[0]
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.end_headers()
        self.wfile.write("Xong! Quay lại cửa sổ terminal.".encode("utf-8"))

    def log_message(self, *a):
        pass


print("Mở trình duyệt để cấp quyền...\n", auth_url)
webbrowser.open(auth_url)
http.server.HTTPServer(("localhost", PORT), H).handle_request()

data = urllib.parse.urlencode({
    "code": code_holder["code"], "client_id": client_id, "client_secret": client_secret,
    "redirect_uri": REDIRECT, "grant_type": "authorization_code",
}).encode()
resp = json.loads(urllib.request.urlopen("https://oauth2.googleapis.com/token", data).read())
print("\nGMAIL_REFRESH_TOKEN =", resp.get("refresh_token") or resp)
