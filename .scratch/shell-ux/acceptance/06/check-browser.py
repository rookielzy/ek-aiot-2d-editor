"""Native mouse drag/drop and resource navigation against both published shells."""
import argparse
import json
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

parser = argparse.ArgumentParser()
parser.add_argument("--vue", default="http://127.0.0.1:5189")
parser.add_argument("--react", default="http://127.0.0.1:5190")
parser.add_argument("--chrome", help="Optional Chromium executable; defaults to Playwright's browser")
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


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=args.chrome, headless=True, args=["--no-sandbox"])
    for framework, base in [("vue", args.vue), ("react", args.react)]:
        for width in [375, 768, 1024, 1440]:
            print(framework, width, flush=True)
            page = browser.new_page(viewport={"width": width, "height": 900})
            errors = []
            page.on("pageerror", lambda error: errors.append(str(error)))
            page.goto(base + "/shell-acceptance.html")
            page.wait_for_function("window.shellAcceptance?.stages().length === 1")
            shell = page.get_by_role("region", name="2D Editor", exact=True)
            resources = shell.get_by_role("button", name="资源面板", exact=True)
            if resources.get_attribute("aria-expanded") == "false":
                resources.click()
            search = shell.get_by_role("searchbox", name="搜索物料", exact=True)
            before = page.evaluate("window.shellAcceptance.documents()[0]")
            search.fill("unmatched")
            expect(shell.get_by_text("没有匹配的物料", exact=True)).to_be_visible()
            search.press("Delete")
            assert page.evaluate("window.shellAcceptance.documents()[0]") == before
            search.fill("矩形")
            node = native_drop(page, shell, "矩形")
            assert node["type"] == "rect"
            shell.get_by_role("button", name="撤销", exact=True).click()
            page.wait_for_function("n => window.shellAcceptance.documents()[0].nodes.length === n", arg=len(before["nodes"]))
            assert page.evaluate("window.shellAcceptance.documents()[0]") == before
            shell.get_by_role("button", name="重做", exact=True).click()
            page.wait_for_function("id => window.shellAcceptance.documents()[0].nodes.at(-1).id === id", arg=node["id"])
            # Closing and reopening changes the viewport, never the document or stage instance.
            saved = page.evaluate("window.shellAcceptance.documents()[0]")
            page.evaluate("window.acceptanceStage = window.shellAcceptance.stages()[0]")
            resources.click()
            expect(resources).to_be_focused()
            resources.click()
            expect(resources).to_be_focused()
            assert page.evaluate("window.acceptanceStage === window.shellAcceptance.stages()[0]")
            assert page.evaluate("window.shellAcceptance.documents()[0]") == saved
            search = shell.get_by_role("searchbox", name="搜索物料", exact=True)
            search.fill("单行文本")
            second = native_drop(page, shell, "单行文本")
            assert second["type"] == "text_single"
            shell.get_by_role("tab", name="图层", exact=True).click()
            options = shell.get_by_role("listbox").get_by_role("option")
            expected_ids = page.evaluate("""() => window.shellAcceptance.documents()[0].nodes
              .map((node,index) => ({node,index})).sort((a,b) => b.node.visual.zIndex-a.node.visual.zIndex || a.index-b.index).map(x => x.node.id)""")
            expect(options).to_have_count(len(expected_ids))
            assert options.evaluate_all("items => items.map(e => e.dataset.nodeId)") == expected_ids
            options.nth(0).click()
            options.nth(1).click(modifiers=["Shift"])
            assert page.evaluate("window.shellAcceptance.selection()[0]") == expected_ids[:2]
            expect(options.nth(0)).to_have_attribute("aria-selected", "true")
            expect(options.nth(1)).to_have_attribute("aria-selected", "true")
            options.nth(0).click(modifiers=["Shift"])
            assert page.evaluate("window.shellAcceptance.selection()[0]") == expected_ids[1:2]
            layer_search = shell.get_by_role("searchbox", name="搜索画布对象", exact=True)
            layer_search.fill("unmatched")
            expect(shell.get_by_text("没有匹配的画布对象", exact=True)).to_be_visible()
            layer_search.fill(second["name"])
            expect(options).to_have_count(1)
            options.click()
            assert page.evaluate("window.shellAcceptance.selection()[0]") == [second["id"]]
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
            page.screenshot(path=str(output / f"{framework}-{width}-layers.png"))
            # No edit mode can create nodes, even with an externally supplied drag payload.
            for mode in ["preview", "display"]:
                page.evaluate("mode => window.shellAcceptance.setMode(mode)", mode)
                page.wait_for_timeout(100)
                saved = page.evaluate("window.shellAcceptance.documents()[0]")
                assert shell.locator('[draggable="true"]').count() == 0
                page.evaluate("""() => {
                  const data = new DataTransfer();
                  data.setData('application/x-ek-editor-material','rect');
                  window.shellAcceptance.stages()[0].container().dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:data,clientX:200,clientY:300}));
                }""")
                assert page.evaluate("window.shellAcceptance.documents()[0]") == saved
            assert not errors, errors
            results.append({"framework": framework, "width": width, "native_drag": True, "position_and_history": True, "reopen_and_drop": True, "layer_search_and_shift": True, "readonly": True, "errors": errors})
            page.close()
        # Two actual instances keep their own documents, accent and theme during resource operations.
        page = browser.new_page(viewport={"width": 1600, "height": 1000})
        page.goto(base + "/shell-acceptance.html?multiple")
        page.wait_for_function("window.shellAcceptance?.stages().length === 2")
        shells = page.get_by_role("region", name="2D Editor", exact=True)
        original = page.evaluate("window.shellAcceptance.documents()[0]")
        resources = shells.nth(1).get_by_role("button", name="资源面板", exact=True)
        if resources.get_attribute("aria-expanded") == "false": resources.click()
        native_drop(page, shells.nth(1), "矩形", index=1)
        assert page.evaluate("window.shellAcceptance.documents()[0]") == original
        assert shells.nth(1).get_attribute("data-ek-theme") == "dark"
        assert shells.nth(1).evaluate("e => getComputedStyle(e).getPropertyValue('--ek-accent').trim()") == "#087e72"
        page.screenshot(path=str(output / f"{framework}-two-instances.png"))
        page.close()
    browser.close()
(output / "browser-results.json").write_text(json.dumps(results, indent=2) + "\n")
print(json.dumps(results, indent=2))
