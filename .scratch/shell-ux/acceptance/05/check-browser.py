"""Real HTTP, test cancellation and canvas runtime bindings in both packaged shells."""
import argparse
import json
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit, parse_qs
from playwright.sync_api import sync_playwright, expect

parser = argparse.ArgumentParser()
parser.add_argument("--chrome", help="Optional Chromium executable; defaults to Playwright's browser")
parser.add_argument("--vue", default="http://127.0.0.1:5189")
parser.add_argument("--react", default="http://127.0.0.1:5190")
args = parser.parse_args()
output = Path(__file__).parent
requests = []

class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def cors(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Accept")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")

    def do_OPTIONS(self):
        self.send_response(204)
        self.cors()
        self.end_headers()

    def do_GET(self):
        self.respond()

    def do_POST(self):
        self.respond()

    def respond(self):
        query = parse_qs(urlsplit(self.path).query)
        body = self.rfile.read(int(self.headers.get("Content-Length", "0"))).decode()
        requests.append({"path": self.path, "body": body, "accept": self.headers.get("Accept")})
        time.sleep(float(query.get("delay", ["0"])[0]))
        status = int(query.get("status", ["200"])[0])
        value = int(query.get("value", ["24"])[0])
        raw = "not json" if "invalid" in query else json.dumps({"values": {"probe:value": value}})
        self.send_response(status)
        self.cors()
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        try:
            self.wfile.write(raw.encode())
        except (BrokenPipeError, ConnectionResetError):
            pass

server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
threading.Thread(target=server.serve_forever, daemon=True).start()
endpoint = f"http://127.0.0.1:{server.server_port}/values"
results = []
try:
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=args.chrome, headless=True, args=["--no-sandbox"])
        for framework, base in [("vue", args.vue), ("react", args.react)]:
            page = browser.new_page(viewport={"width": 1440, "height": 1000})
            errors = []
            page.on("pageerror", lambda error: errors.append(str(error)))
            page.goto(base + "/shell-acceptance.html?runtime")
            page.wait_for_function("window.shellAcceptance?.stages().length === 1")
            trigger = page.get_by_role("button", name="数据源", exact=True).first
            trigger.click()
            dialog = page.get_by_role("dialog", name="HTTP 数据源", exact=True)
            dialog.get_by_role("button", name="新增数据源", exact=True).click()

            def field(name, value):
                control = dialog.get_by_label(name, exact=True)
                control.fill(value)
                control.press("Enter")

            def test():
                dialog.get_by_role("button", name="测试当前", exact=True).click()

            def preview(name):
                return dialog.get_by_text(name, exact=True).locator("..").locator("pre")

            field("URL", endpoint + "?site=${site}")
            dialog.get_by_label("模式", exact=True).select_option("object")
            field("对象路径", "values")
            test()
            expect(dialog.get_by_text("request", exact=True)).to_be_visible()
            before = page.evaluate("window.shellAcceptance.documents()[0]")
            field("site", "north")
            assert page.evaluate("window.shellAcceptance.documents()[0]") == before
            field("JSON Body", '{"site":"${site}"}')
            dialog.get_by_role("button", name="新增 Header", exact=True).click()
            field("Headers Key 1", "Accept")
            field("Headers Value 1", "application/json")
            field("URL", endpoint + "?site=${site}&delay=0.2")
            test()
            expect(dialog.get_by_text("请求中", exact=True).first).to_be_visible()
            expect(preview("映射值")).to_contain_text('"probe:value": 24')
            expect(preview("原始响应")).to_contain_text('"values"')
            expect(dialog.get_by_text(endpoint + "?site=north&delay=0.2", exact=False).first).to_be_visible()
            assert json.loads(requests[-1]["body"])["site"] == "north"
            assert set(json.loads(requests[-1]["body"])["keys"]) >= {"probe:value", "probe:host"}, (requests[-1], page.evaluate("window.shellAcceptance.documents()[0].nodes[0]"))
            assert requests[-1]["accept"] == "application/json"
            page.screenshot(path=str(output / f"{framework}-success.png"))
            for suffix, diagnostic in [("?status=503", "http 503"), ("?invalid=1", "mapping")]:
                field("URL", endpoint + suffix)
                test()
                expect(dialog.get_by_text(diagnostic, exact=True)).to_be_visible()
                expect(preview("映射值")).to_have_text("{}")
            field("超时（ms）", "100")
            field("URL", endpoint + "?delay=0.5")
            test()
            expect(dialog.get_by_text("Request timed out after 100ms", exact=True)).to_be_visible()
            page.screenshot(path=str(output / f"{framework}-timeout.png"))
            field("超时（ms）", "3000")
            field("URL", endpoint + "?delay=0.5&value=99")
            test()
            dialog.get_by_role("button", name="清空结果", exact=True).click()
            page.wait_for_timeout(600)
            expect(preview("映射值")).to_have_text("{}")
            test()
            dialog.get_by_role("button", name="关闭", exact=True).click()
            expect(trigger).to_be_focused()
            page.wait_for_timeout(600)
            trigger.click()
            expect(preview("映射值")).to_have_text("{}")
            field("URL", endpoint)
            test()
            expect(preview("映射值")).to_contain_text('"probe:value": 24')
            for width in [375, 768, 1024, 1440]:
                page.set_viewport_size({"width": width, "height": 1000})
                expect(dialog).to_be_visible()
                assert dialog.evaluate("e => e.scrollWidth <= e.clientWidth + 1")
                for _ in range(12):
                    page.keyboard.press("Tab")
                    assert dialog.evaluate("e => e.contains(document.activeElement)")
            page.set_viewport_size({"width": 1440, "height": 1000})
            dialog.get_by_role("button", name="关闭", exact=True).click()
            page.evaluate("window.shellAcceptance.setMode('display')")
            page.wait_for_function("window.shellAcceptance.stages()[0].find('Text').some(t => t.text().includes('24 °C'))")
            texts = page.evaluate("window.shellAcceptance.stages()[0].find('Text').map(t => t.text())")
            assert any("7 °C" in text for text in texts), texts
            assert not any("-1 °C" in text for text in texts), texts
            page.screenshot(path=str(output / f"{framework}-runtime.png"))
            assert not errors, errors
            results.append({"framework": framework, "real_http_post_template_required_keys": True, "error_timeout_clear_close": True, "runtime_dataset_overrides_host": True, "host_binding_retained": True, "canvas_texts": texts, "errors": errors})
            page.close()
        browser.close()
finally:
    server.shutdown()
(output / "browser-results.json").write_text(json.dumps(results, indent=2, ensure_ascii=False) + "\n")
print(json.dumps(results, indent=2, ensure_ascii=False))
