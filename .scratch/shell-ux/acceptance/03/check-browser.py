"""Public shell focus and hotkey acceptance against built packages."""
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

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=args.chrome, headless=True, args=["--no-sandbox"])
    for framework, base in [("vue", args.vue), ("react", args.react)]:
        page = browser.new_page(viewport={"width": 1600, "height": 1000})
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto(base + "/shell-acceptance.html?multiple")
        page.wait_for_function("window.shellAcceptance?.stages().length === 2")
        page.wait_for_timeout(200)
        shells = page.locator(".instance")
        original = page.evaluate("window.shellAcceptance.documents()")
        # Use each real Konva node to give both documents a selection.
        for index in range(2):
            point = page.evaluate("""index => {
              const stage = window.shellAcceptance.stages()[index];
              const node = window.shellAcceptance.documents()[index].nodes[0];
              const point = stage.getLayers()[1].getChildren()[0].getAbsoluteTransform().point({x: node.visual.x + node.visual.width/2, y: node.visual.y + node.visual.height/2});
              const box = stage.container().getBoundingClientRect();
              return {x: box.x + point.x, y: box.y + point.y, id: node.id};
            }""", index)
            page.mouse.click(point["x"], point["y"])
            page.wait_for_function("({index,id}) => window.shellAcceptance.selection()[index].includes(id)", arg={"index": index, "id": point["id"]})
        resources = shells.nth(1).get_by_role("button", name="资源面板", exact=True)
        if resources.get_attribute("aria-expanded") == "false":
            resources.click()
        material_tab = shells.nth(1).get_by_role("tab", name="物料", exact=True)
        material_tab.focus()
        tab_documents = page.evaluate("window.shellAcceptance.documents()")
        page.keyboard.press("ArrowRight")
        expect(shells.nth(1).get_by_role("tab", name="图层", exact=True)).to_be_focused()
        page.keyboard.press("Delete")
        assert page.evaluate("window.shellAcceptance.documents()") == tab_documents
        resources.click()
        page.mouse.click(point["x"], point["y"])
        page.keyboard.press("Delete")
        page.wait_for_function("n => window.shellAcceptance.documents()[1].nodes.length < n", arg=len(original[1]["nodes"]))
        assert page.evaluate("window.shellAcceptance.documents()[0]") == original[0]
        page.keyboard.press("Control+z")
        page.wait_for_function("n => window.shellAcceptance.documents()[1].nodes.length === n", arg=len(original[1]["nodes"]))
        # Host editable controls must never change either canvas document.
        page.evaluate("""() => {
          for (const tag of ['input', 'textarea', 'div']) {
            const element = document.createElement(tag); element.id = 'host-' + tag;
            if (tag === 'div') element.contentEditable = 'true';
            document.body.prepend(element);
          }
        }""")
        before = page.evaluate("window.shellAcceptance.documents()")
        for tag in ["input", "textarea", "div"]:
            page.locator("#host-" + tag).focus()
            for key in ["Delete", "Control+z", "Control+c", "Control+v"]:
                page.keyboard.press(key)
            assert page.evaluate("window.shellAcceptance.documents()") == before
        for index in range(2):
            trigger = shells.nth(index).get_by_role("button", name="数据源", exact=True).first
            trigger.click()
            dialog = page.get_by_role("dialog", name="HTTP 数据源", exact=True)
            expect(dialog).to_be_visible()
            box = dialog.bounding_box()
            assert abs(box["y"]) < 1 and abs(box["height"] - 1000) < 1, box
            assert abs(box["x"] + box["width"] - 1600) < 1, box
            assert dialog.evaluate("e => e.contains(document.activeElement)")
            expected_theme = "dark" if index else "light"
            expected_accent = "#087e72" if index else "#3155ff"
            assert dialog.evaluate("e => e.closest('[data-ek-theme]').dataset.ekTheme") == expected_theme
            assert dialog.evaluate("e => getComputedStyle(e).getPropertyValue('--ek-accent').trim()") == expected_accent
            before = page.evaluate("window.shellAcceptance.documents()")
            # A modal button must not delete or undo canvas content.
            page.keyboard.press("Delete")
            page.keyboard.press("Control+z")
            assert page.evaluate("window.shellAcceptance.documents()") == before
            for key in ["Tab"] * 20 + ["Shift+Tab"] * 20:
                page.keyboard.press(key)
                assert dialog.evaluate("e => e.contains(document.activeElement)")
            dialog.get_by_role("button", name="新增数据源", exact=True).click()
            name = dialog.get_by_label("名称", exact=True)
            name.fill("Cancelled draft")
            saved = page.evaluate(f"window.shellAcceptance.documents()[{index}].runtimeDatasets[0].name")
            name.press("Escape")
            expect(dialog).to_be_visible()
            box = dialog.bounding_box()
            assert abs(box["y"]) < 1 and abs(box["height"] - 1000) < 1, box
            assert abs(box["x"] + box["width"] - 1600) < 1, box
            expect(name).to_have_value(saved)
            assert page.evaluate(f"window.shellAcceptance.documents()[{index}].runtimeDatasets[0].name") == saved
            page.screenshot(path=str(output / f"{framework}-{expected_theme}-sheet.png"))
            name.press("Escape")
            expect(dialog).to_have_count(0)
            expect(trigger).to_be_focused()
        # Remove the exact trigger after opening: focus falls back to its own shell.
        trigger = shells.nth(1).get_by_role("button", name="数据源", exact=True).first
        handle = trigger.element_handle()
        trigger.click()
        handle.evaluate("e => e.remove()")
        page.get_by_role("dialog").get_by_role("button", name="关闭", exact=True).focus()
        page.keyboard.press("Escape")
        page.wait_for_function("document.activeElement === document.querySelectorAll('.instance')[1].firstElementChild")
        assert not errors, errors
        results.append({"framework": framework, "two_documents": True, "host_editable_controls": True, "tabs_own_arrows": True, "modal_hotkeys": True, "tab_trap": True, "draft_escape": True, "focus_restore_and_fallback": True, "portal_theme": True, "errors": errors})
        page.close()
    browser.close()
(output / "browser-results.json").write_text(json.dumps(results, indent=2) + "\n")
print(json.dumps(results, indent=2))
