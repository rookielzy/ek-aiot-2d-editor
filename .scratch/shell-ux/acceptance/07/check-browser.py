"""Public shell property edits against built packages and real Konva canvases."""
import argparse
import json
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

parser = argparse.ArgumentParser()
parser.add_argument("--vue", default="http://127.0.0.1:5189")
parser.add_argument("--react", default="http://127.0.0.1:5190")
parser.add_argument("--chrome", default="/home/slimj/.cache/ms-playwright/chromium-1243/chrome-linux64/chrome")
args = parser.parse_args()
output = Path(__file__).parent
results = []

def native_drop(page, shell, name, index=0):
    card = shell.locator(f'[draggable="true"][aria-label="{name}"]')
    card.scroll_into_view_if_needed()
    box = card.bounding_box()
    target = page.evaluate("""index => {
      const stage = window.shellAcceptance.stages()[index];
      const box = stage.container().getBoundingClientRect();
      const local = {x: box.width - 20, y: box.height * .65};
      const world = stage.getLayers()[1].getChildren()[0].getAbsoluteTransform().copy().invert().point(local);
      return {x: box.x + local.x, y: box.y + local.y, world};
    }""", index)
    count = page.evaluate("i => window.shellAcceptance.documents()[i].nodes.length", index)
    page.mouse.move(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
    page.mouse.down()
    page.mouse.move(target["x"], target["y"], steps=20)
    page.mouse.move(target["x"], target["y"], steps=2)
    page.mouse.up()
    page.wait_for_function("p => window.shellAcceptance.documents()[p.i].nodes.length === p.n + 1", arg={"i": index, "n": count})
    node = page.evaluate("i => window.shellAcceptance.documents()[i].nodes.at(-1)", index)
    assert abs(node["visual"]["x"] + node["visual"]["width"] / 2 - target["world"]["x"]) < 2, node
    assert abs(node["visual"]["y"] + node["visual"]["height"] / 2 - target["world"]["y"]) < 2, node
    assert page.evaluate("i => window.shellAcceptance.selection()[i]", index) == [node["id"]]
    assert page.evaluate("i => window.shellAcceptance.history()[i].undoTarget.commandType", index) == "node.add-from-material"
    return node


def snapshot(page):
    return page.evaluate("window.shellAcceptance.documents()[0]")

def rendered(page, node_id):
    return page.evaluate("""id => {
      const group = window.shellAcceptance.stages()[0].findOne('#' + id);
      const shape = group.getChildren().find(n => n.getClassName() === 'Rect' && n.listening());
      return {x:group.x(), opacity:group.opacity(), visible:group.visible(), width:shape.width(), fill:shape.fill()};
    }""", node_id)

def panel(page):
    return page.get_by_role("tabpanel", name="属性", exact=True)

def edit(page, name, value):
    control = panel(page).get_by_label(name, exact=True).first
    control.fill(value)
    control.press("Enter")
    page.wait_for_timeout(100)

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=args.chrome, headless=True, args=["--no-sandbox"])
    for framework, base in [("vue", args.vue), ("react", args.react)]:
        for width in [375, 768, 1024, 1440]:
            print(framework, width, flush=True)
            page = browser.new_page(viewport={"width":width,"height":900})
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.goto(base + "/shell-acceptance.html")
            page.wait_for_function("window.shellAcceptance?.stages().length === 1")
            shell = page.get_by_role("region", name="2D Editor", exact=True)
            props = shell.get_by_role("button", name="属性面板", exact=True)
            resources = shell.get_by_role("button", name="资源面板", exact=True)
            if props.get_attribute("aria-expanded") == "false": props.click()
            canvas = shell.get_by_role("tabpanel", name="画布设置", exact=True)
            canvas.get_by_label("宽", exact=True).fill("1400")
            canvas.get_by_label("宽", exact=True).press("Enter")
            page.wait_for_function("window.shellAcceptance.documents()[0].canvas.fixedSize.width === 1400")
            shell.get_by_role("button", name="撤销", exact=True).click()
            page.wait_for_function("window.shellAcceptance.documents()[0].canvas.fixedSize.width === 1280")
            if resources.get_attribute("aria-expanded") == "false": resources.click()
            # Keep the right overlay out of the actual drag path on narrow containers.
            if props.get_attribute("aria-expanded") == "true": props.click()
            node = native_drop(page, shell, "矩形")
            resources.click()
            if props.get_attribute("aria-expanded") == "false": props.click()
            expect(panel(page).get_by_label("名称", exact=True)).to_be_visible()
            edit(page, "名称", "Properties rectangle")
            edit(page, "X", "300")
            edit(page, "W", "140")
            edit(page, "透明度", "0.45")
            actual = snapshot(page)["nodes"][-1]
            assert actual["name"] == "Properties rectangle"
            assert actual["visual"]["x"] == 300 and actual["visual"]["width"] == 140
            assert rendered(page, node["id"])["opacity"] == .45
            shell.get_by_role("button", name="撤销", exact=True).click()
            page.wait_for_function("id => window.shellAcceptance.stages()[0].findOne('#'+id).opacity() === 1", arg=node["id"])
            shell.get_by_role("button", name="重做", exact=True).click()
            page.wait_for_function("id => window.shellAcceptance.stages()[0].findOne('#'+id).opacity() === .45", arg=node["id"])
            edit(page, "透明度", "")
            assert snapshot(page)["nodes"][-1]["visual"]["opacity"] == .45
            color = panel(page).get_by_role("region", name="外观", exact=True).get_by_label("填充", exact=True)
            color.evaluate("e => {e.value='#225588'; e.dispatchEvent(new Event('input',{bubbles:true}));}")
            assert snapshot(page)["nodes"][-1]["visual"]["fill"] != "#225588"
            color.evaluate("e => e.dispatchEvent(new Event('change',{bubbles:true}))")
            page.wait_for_function("id => window.shellAcceptance.stages()[0].findOne('#'+id).find('Rect').some(s => s.fill() === '#225588')", arg=node["id"])
            assert snapshot(page)["nodes"][-1]["visual"]["fill"] == "#225588"
            appearance = panel(page).get_by_role("region", name="外观", exact=True)
            border = appearance.get_by_label("边框", exact=True)
            if border.is_checked(): border.click()
            assert snapshot(page)["nodes"][-1]["visual"]["strokeWidth"] == 0
            stroke = appearance.get_by_label("边框色", exact=True)
            stroke.evaluate("e => {e.value='#224466'; e.dispatchEvent(new Event('input',{bubbles:true}));}")
            page.wait_for_function("id => window.shellAcceptance.stages()[0].findOne('#'+id).find('Rect').some(s => s.stroke() === '#224466' && s.strokeWidth() === 2)", arg=node["id"])
            assert snapshot(page)["nodes"][-1]["visual"]["strokeWidth"] == 0
            stroke.press("Escape")
            page.wait_for_function("id => window.shellAcceptance.stages()[0].findOne('#'+id).find('Rect').some(s => s.listening() && s.strokeWidth() === 0)", arg=node["id"])
            stroke.evaluate("e => {e.value='#224466'; e.dispatchEvent(new Event('input',{bubbles:true})); e.dispatchEvent(new Event('change',{bubbles:true}));}")
            page.wait_for_function("window.shellAcceptance.documents()[0].nodes.at(-1).visual.strokeWidth === 2")
            x = panel(page).get_by_label("X", exact=True)
            x.focus(); x.press("Delete"); x.fill("999"); x.press("Escape")
            assert snapshot(page)["nodes"][-1]["visual"]["x"] == 300
            assert len(snapshot(page)["nodes"]) > 1
            bounds = x.bounding_box()
            assert bounds["height"] <= 34 if shell.bounding_box()["width"] >= 1024 else bounds["height"] >= 44
            # Long business content can be reached in its own scrolling tab panel.
            panel(page).evaluate("e => e.scrollTop=e.scrollHeight")
            scroll = panel(page).evaluate("e => ({height:e.clientHeight,scroll:e.scrollHeight,top:e.scrollTop})")
            assert scroll["scroll"] > scroll["height"] and scroll["top"] > 0, scroll
            page.screenshot(path=str(output / f"{framework}-{width}-scroll.png"))
            panel(page).evaluate("e => e.scrollTop=0")
            page.screenshot(path=str(output / f"{framework}-{width}-properties.png"))
            # Collapse/reopen changes the canvas bounds but preserves the Stage and document.
            saved = snapshot(page)
            page.evaluate("window.savedStage=window.shellAcceptance.stages()[0]")
            old_size = page.evaluate("window.savedStage.size()")
            props.click(); page.wait_for_timeout(150)
            if shell.bounding_box()["width"] >= 1024: assert page.evaluate("window.savedStage.width()") > old_size["width"]
            props.click(); page.wait_for_timeout(150)
            assert page.evaluate("window.savedStage === window.shellAcceptance.stages()[0]")
            assert snapshot(page) == saved
            if shell.bounding_box()["width"] >= 1024: assert page.evaluate("window.savedStage.size()") == old_size
            # Focused tab arrows use the framework's primitive and return to canvas settings.
            shell.get_by_role("tab", name="属性", exact=True).focus()
            page.keyboard.press("ArrowLeft")
            expect(shell.get_by_role("tab", name="画布设置", exact=True)).to_have_attribute("aria-selected", "true")
            shell.get_by_role("tab", name="属性", exact=True).click()
            page.evaluate("window.shellAcceptance.setMode('preview')")
            expect(panel(page).get_by_label("X", exact=True)).to_be_disabled()
            assert snapshot(page) == saved
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
            assert not errors, errors
            results.append({"framework":framework,"width":width,"document_and_canvas":True,"undo_redo":True,"density":bounds["height"],"scroll":scroll,"resize_restore":True,"keyboard_and_preview":True,"errors":errors})
            page.close()
        page = browser.new_page(viewport={"width": 1800, "height": 1000})
        page.goto(base + "/shell-acceptance.html?multiple")
        page.wait_for_function("window.shellAcceptance?.stages().length === 2")
        shells = page.get_by_role("region", name="2D Editor", exact=True)
        original = page.evaluate("window.shellAcceptance.documents()[0]")
        dark = shells.nth(1)
        props = dark.get_by_role("button", name="属性面板", exact=True)
        if props.get_attribute("aria-expanded") == "false": props.click()
        settings = dark.get_by_role("tabpanel", name="画布设置", exact=True)
        width_input = settings.get_by_label("宽", exact=True)
        width_input.fill("1500"); width_input.press("Enter")
        page.wait_for_function("window.shellAcceptance.documents()[1].canvas.fixedSize.width === 1500")
        assert page.evaluate("window.shellAcceptance.documents()[0]") == original
        assert dark.get_attribute("data-ek-theme") == "dark"
        assert dark.evaluate("e => getComputedStyle(e).getPropertyValue('--ek-accent').trim()") == "#087e72"
        assert width_input.evaluate("e => getComputedStyle(e).backgroundColor") != "rgb(255, 255, 255)"
        page.screenshot(path=str(output / f"{framework}-two-themes.png"))
        results.append({"framework": framework, "two_instance_themes": True, "isolated_property_edits": True})
        page.close()
    browser.close()
(output / "browser-results.json").write_text(json.dumps(results, indent=2) + "\n")
