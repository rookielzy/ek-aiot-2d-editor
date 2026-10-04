"""Dataset configuration through both public shells and a real local HTTP endpoint."""
import argparse
import json
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

parser = argparse.ArgumentParser()
parser.add_argument("--vue", default="http://127.0.0.1:5189")
parser.add_argument("--react", default="http://127.0.0.1:5190")
parser.add_argument("--chrome", default="/home/slimj/.cache/ms-playwright/chromium-1243/chrome-linux64/chrome")
args = parser.parse_args()
output = Path(__file__).parent
requests = []


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def cors(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Accept")

    def do_OPTIONS(self):
        self.send_response(204)
        self.cors()
        self.end_headers()

    def do_POST(self):
        body = self.rfile.read(int(self.headers.get("Content-Length", "0"))).decode()
        requests.append({"path": self.path, "body": body, "accept": self.headers.get("Accept")})
        response = json.dumps({"data": {"values": {"north:temperature": 24}}}).encode()
        self.send_response(200)
        self.cors()
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(response)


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
            page.goto(base + "/shell-acceptance.html?multiple")
            page.wait_for_function("window.shellAcceptance?.stages().length === 2")
            original = page.evaluate("window.shellAcceptance.documents()")
            for index, theme in [(0, "light"), (1, "dark")]:
                shell = page.get_by_role("region").nth(index)
                trigger = shell.get_by_role("button", name="数据源", exact=True).first
                trigger.click()
                dialog = page.get_by_role("dialog", name="HTTP 数据源", exact=True)
                expect(dialog).to_be_visible()
                assert dialog.evaluate("e => e.contains(document.activeElement)")
                dialog.get_by_role("button", name="新增数据源", exact=True).click()
                name = dialog.get_by_label("名称", exact=True)
                name.fill("North")
                name.press("Enter")
                dialog.get_by_label("URL", exact=True).fill(endpoint)
                dialog.get_by_label("keys 参数名", exact=True).fill("points")
                dialog.get_by_label("轮询间隔（ms）", exact=True).fill("7000")
                dialog.get_by_label("超时（ms）", exact=True).fill("4500")
                body = dialog.get_by_label("JSON Body", exact=True)
                body.fill('{"site":"north"}')
                body.press("Enter")
                dialog.get_by_role("button", name="新增 Query", exact=True).click()
                dialog.get_by_label("Query Key 1", exact=True).fill("site")
                dialog.get_by_label("Query Value 1", exact=True).fill("north")
                # Commit the entry value before the next discrete operation.
                dialog.get_by_label("Query Value 1", exact=True).press("Enter")
                dialog.get_by_role("button", name="新增 Header", exact=True).click()
                dialog.get_by_label("Headers Key 1", exact=True).fill("Accept")
                dialog.get_by_label("Headers Value 1", exact=True).fill("application/json")
                dialog.get_by_label("Headers Value 1", exact=True).press("Enter")
                dialog.get_by_label("模式", exact=True).select_option("object")
                dialog.get_by_label("对象路径", exact=True).fill("data.values")
                dialog.get_by_label("对象路径", exact=True).press("Enter")
                configured = page.evaluate(f"window.shellAcceptance.documents()[{index}].runtimeDatasets[0]")
                assert configured["name"] == "North" and configured["request"]["method"] == "POST"
                assert configured["request"]["intervalMs"] == 7000
                assert configured["request"]["timeoutMs"] == 4500
                assert configured["request"]["requiredKeysParamName"] == "points"
                assert configured["request"]["query"][0]["value"] == "north"
                assert configured["mapping"] == {"mode": "object", "objectPath": "data.values"}
                dialog.get_by_role("button", name="测试当前", exact=True).click()
                expect(dialog.get_by_text('"north:temperature": 24', exact=False).first).to_be_visible()
                assert requests[-1]["accept"] == "application/json"
                assert "site=north" in requests[-1]["path"]
                assert json.loads(requests[-1]["body"])["site"] == "north"
                # Real pointer ordering: discard dirty text before button blur.
                name.fill("Discard on duplicate")
                dialog.get_by_role("button", name="复制", exact=True).click()
                expect(name).to_have_value("North Copy")
                dialog.get_by_role("button", name="上移", exact=True).click()
                assert page.evaluate(f"window.shellAcceptance.documents()[{index}].runtimeDatasets.map(d => d.name)") == ["North Copy", "North"]
                expect(dialog.get_by_role("button", name="上移", exact=True)).to_be_disabled()
                dialog.get_by_role("button", name="删除", exact=True).click()
                expect(name).to_have_value("North")
                name.fill("Discard on disable")
                dialog.get_by_label("North 启用", exact=True).uncheck()
                assert page.evaluate(f"window.shellAcceptance.documents()[{index}].runtimeDatasets[0].name") == "North"
                assert not page.evaluate(f"window.shellAcceptance.documents()[{index}].runtimeDatasets[0].enabled")
                dialog.get_by_role("button", name="关闭", exact=True).click()
                expect(trigger).to_be_focused()
                shell.get_by_role("button", name="撤销", exact=True).click()
                assert page.evaluate(f"window.shellAcceptance.documents()[{index}].runtimeDatasets[0].enabled")
                shell.get_by_role("button", name="重做", exact=True).click()
                assert not page.evaluate(f"window.shellAcceptance.documents()[{index}].runtimeDatasets[0].enabled")
                trigger.click()
                for width in [375, 768, 1024, 1440]:
                    page.set_viewport_size({"width": width, "height": 1000})
                    expect(dialog).to_be_visible()
                    box = dialog.bounding_box()
                    assert abs(box["x"] + box["width"] - width) < 1
                    assert dialog.evaluate("e => e.scrollWidth <= e.clientWidth + 1")
                    expect(dialog.get_by_role("button", name="North", exact=True)).to_be_in_viewport()
                    for key in ["Tab"] * 12 + ["Shift+Tab"] * 12:
                        page.keyboard.press(key)
                        assert dialog.evaluate("e => e.contains(document.activeElement)")
                    dialog.get_by_role("button", name="测试当前", exact=True).scroll_into_view_if_needed()
                    expect(dialog.get_by_role("button", name="测试当前", exact=True)).to_be_in_viewport()
                    name.scroll_into_view_if_needed()
                    page.screenshot(path=str(output / f"{framework}-{theme}-{width}.png"))
                name.fill("Escape-canceled")
                name.press("Escape")
                expect(dialog).to_be_visible()
                expect(name).to_have_value("North")
                name.press("Escape")
                expect(dialog).to_have_count(0)
                expect(trigger).to_be_focused()
                trigger.click()
                name.fill("Outside-dismiss canceled")
                page.mouse.click(100, 500)
                expect(dialog).to_have_count(0)
                assert page.evaluate(f"window.shellAcceptance.documents()[{index}].runtimeDatasets[0].name") == "North"
                current = page.evaluate("window.shellAcceptance.documents()")
                assert current[index]["nodes"] == original[index]["nodes"]
                assert current[index]["canvas"] == original[index]["canvas"]
            assert not errors, errors
            results.append({"framework": framework, "config_fields": True, "real_http_request": True, "crud_selection_history": True, "pointer_draft_cancellation": True, "outside_dismiss_cancellation": True, "widths": [375, 768, 1024, 1440], "themes": ["light", "dark"], "focus_trap_restore": True, "errors": errors})
            page.close()
        browser.close()
finally:
    server.shutdown()
(output / "browser-results.json").write_text(json.dumps(results, indent=2) + "\n")
print(json.dumps(results, indent=2))
