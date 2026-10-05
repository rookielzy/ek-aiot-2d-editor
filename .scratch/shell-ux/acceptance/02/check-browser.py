"""Check the public shells against built packages. Requires Python Playwright.

Build both packages, start the two playgrounds, then run with their base URLs.
"""
import argparse
import json
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

parser = argparse.ArgumentParser()
parser.add_argument("--vue", default="http://127.0.0.1:5187")
parser.add_argument("--react", default="http://127.0.0.1:5188")
parser.add_argument("--chrome", default="/home/slimj/.cache/ms-playwright/chromium-1243/chrome-linux64/chrome")
args = parser.parse_args()
output = Path(__file__).parent
results = []

VIEW = """() => {
 const stage = window.shellAcceptance.stages()[0];
 const group = stage.getLayers()[1].getChildren()[0];
 return { ...stage.size(), scale: group.scaleX(), position: group.position() };
}"""
POINT = """() => {
 const stage = window.shellAcceptance.stages()[0];
 const node = window.shellAcceptance.documents()[0].nodes[0];
 const point = stage.getLayers()[1].getChildren()[0].getAbsoluteTransform().point({ x: node.visual.x + node.visual.width / 2, y: node.visual.y + node.visual.height / 2 });
 const box = stage.container().getBoundingClientRect();
 return { x: box.x + point.x, y: box.y + point.y, id: node.id };
}"""

def pause(page):
    page.wait_for_timeout(150)

def button(page, name):
    return page.get_by_role("button", name=name, exact=True)

def no_overflow(page):
    return page.evaluate("document.documentElement.scrollWidth <= innerWidth")

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=args.chrome, headless=True, args=["--no-sandbox"])
    for framework, base in [("vue", args.vue), ("react", args.react)]:
        errors = []
        context = browser.new_context(viewport={"width": 1440, "height": 900}, color_scheme="light")
        page = context.new_page()
        page.on("pageerror", lambda e: errors.append(str(e)))
        url = base + "/shell-acceptance.html"
        page.goto(url)
        page.wait_for_function("Boolean(window.shellAcceptance?.stages().length)")
        pause(page)
        before = page.evaluate("window.shellAcceptance.documents()")
        assert page.get_by_label("间距", exact=True).input_value() == "24"
        spacing = page.get_by_label("间距", exact=True)
        spacing.fill("32")
        spacing.press("Enter")
        page.wait_for_function("window.shellAcceptance.documents()[0].canvas.grid.size === 32")
        button(page, "撤销").click()
        page.wait_for_function("window.shellAcceptance.documents()[0].canvas.grid.size === 24")
        host = page.locator("#host-control")
        host_style = host.evaluate("e => ({color:getComputedStyle(e).color,background:getComputedStyle(e).backgroundColor,font:getComputedStyle(e).font})")
        page.mouse.move(1000, 0)
        page.keyboard.press("Tab")
        button(page, "资源面板").focus()
        expect(page.get_by_role("tooltip", include_hidden=True).first).to_be_visible(timeout=15000)
        page.mouse.move(1000, 0)
        point = page.evaluate(POINT)
        page.mouse.click(point["x"], point["y"])
        page.wait_for_function("id => window.shellAcceptance.selection()[0][0] === id", arg=point["id"])
        page.screenshot(path=str(output / f"{framework}-A.png"))
        old_view = page.evaluate(VIEW)
        button(page, "放大").click()
        pause(page)
        zoomed = page.evaluate(VIEW)
        assert zoomed["scale"] > old_view["scale"]
        button(page, "资源面板").click()
        button(page, "属性面板").click()
        pause(page)
        collapsed = page.evaluate(VIEW)
        assert collapsed["width"] > zoomed["width"]
        assert collapsed["scale"] == zoomed["scale"]
        page.screenshot(path=str(output / f"{framework}-collapsed.png"))
        button(page, "重置视角").click()
        pause(page)
        assert page.evaluate(VIEW)["scale"] == 1
        button(page, "适配画布").click()
        pause(page)
        fitted = page.evaluate(VIEW)
        assert abs(fitted["scale"] - min(fitted["width"] / 1280, fitted["height"] / 720)) < .0001
        button(page, "资源面板").click()
        button(page, "属性面板").click()
        page.get_by_role("combobox", name="主题", exact=True).select_option("dark")
        pause(page)
        assert page.locator("[data-ek-theme]").first.get_attribute("data-ek-theme") == "dark"
        page.screenshot(path=str(output / f"{framework}-dark.png"))
        assert host.evaluate("e => ({color:getComputedStyle(e).color,background:getComputedStyle(e).backgroundColor,font:getComputedStyle(e).font})") == host_style
        page.get_by_role("combobox", name="主题", exact=True).select_option("system")
        page.emulate_media(color_scheme="light")
        expect(page.locator("[data-ek-theme]").first).to_have_attribute("data-ek-theme", "light")
        page.emulate_media(color_scheme="dark")
        expect(page.locator("[data-ek-theme]").first).to_have_attribute("data-ek-theme", "dark")
        assert page.evaluate("window.shellAcceptance.documents()") == before
        for width in [375, 768, 1024, 1440]:
            page.set_viewport_size({"width": width, "height": 900})
            pause(page)
            assert no_overflow(page), (framework, width, "horizontal overflow")
            assert page.evaluate(VIEW)["width"] > 0
            if width < 1024:
                expect(button(page, "资源面板")).to_have_attribute("aria-expanded", "false")
                button(page, "资源面板").click()
                expect(page.get_by_role("tab", name="物料", exact=True)).to_be_visible()
                button(page, "收起面板").click()
                expect(button(page, "资源面板")).to_be_focused()
                button(page, "属性面板").click()
                page.get_by_role("tab", name="画布设置", exact=True).click()
                expect(page.get_by_role("combobox", name="尺寸模式", exact=True)).to_be_visible()
                button(page, "属性面板").click()
            page.screenshot(path=str(output / f"{framework}-{width}.png"))
            results.append({"framework": framework, "width": width, "overflow": False, "view": page.evaluate(VIEW)})
        page.goto(url + "?multiple")
        page.wait_for_function("window.shellAcceptance?.stages().length === 2")
        themes = page.get_by_role("region", name="2D Editor", exact=True)
        assert themes.count() == 2
        assert themes.nth(0).get_attribute("data-ek-theme") == "light"
        assert themes.nth(1).get_attribute("data-ek-theme") == "dark"
        colors = themes.evaluate_all("roots => roots.map(r=>getComputedStyle(r).getPropertyValue('--ek-accent').trim())")
        assert colors == ["#3155ff", "#087e72"]
        assert no_overflow(page)
        page.screenshot(path=str(output / f"{framework}-multiple.png"))
        for mode in ["preview", "display"]:
            page.set_viewport_size({"width": 375, "height": 900})
            page.goto(url + "?mode=" + mode)
            page.wait_for_function("Boolean(window.shellAcceptance?.stages().length)")
            button(page, "适配画布").click()
            assert no_overflow(page)
            assert button(page, "删除").count() == 0
            page.screenshot(path=str(output / f"{framework}-{mode}-375.png"))
        assert not errors, errors
        context.close()
    browser.close()
(output / "browser-results.json").write_text(json.dumps(results, ensure_ascii=False, indent=2) + "\n")
print("PASS: both built shells, real selection/view, system theme, scoped styles, 4 widths, multi-instance and readonly modes")
