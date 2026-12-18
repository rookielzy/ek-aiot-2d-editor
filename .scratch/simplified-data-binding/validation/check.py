"""Run with both Vite hosts on 5173/5174 and the local IoT server on 4310."""

from pathlib import Path
from playwright.sync_api import sync_playwright, expect
from PIL import Image, ImageChops
import copy, json, os, sys

OUT = Path(__file__).parent
CHROME = os.getenv("CHROME", r"C:\Program Files\Google\Chrome\Application\chrome.exe")


def node_by_id(document, node_id):
    for node in document["nodes"]:
        if node["id"] == node_id:
            return node
    raise AssertionError(f"Missing sample node {node_id}")


def check(browser, framework, port, variant, width):
    label = framework + "-" + variant
    page = browser.new_page(viewport={"width": width, "height": 1024})
    page.set_default_timeout(35000)
    errors, replies = [], []

    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("dialog", lambda dialog: dialog.accept())
    page.on(
        "response",
        lambda r: (
            replies.append(r.status)
            if "/local-api/api/devices/realtime" in r.url
            else None
        ),
    )
    ev = page.evaluate

    def role(kind, name, scope=page):
        return scope.get_by_role(kind, name=name, exact=True)

    def click(name, scope=page):
        role("button", name, scope).click()

    def shot(name):
        page.wait_for_timeout(320)
        page.screenshot(path=OUT / f"{label}-{name}.png")

    def doc():
        return ev("shellAcceptance.documents()[0]")

    def points():
        return node_by_id(doc(), "pump")["businessData"]["dataBindings"]

    def geo():
        return node_by_id(doc(), "supply-loop")["geometryData"]

    def select(node):
        ev("(id)=>shellAcceptance.select(id?[id]:[])", node)
        page.wait_for_timeout(420)
        if node and not page.get_by_text("数据", exact=True).first.is_visible():
            click("属性面板")

    def choose(name, scope=page):
        search = scope.locator("input[role=combobox]").first
        if framework == "react":
            trigger = scope.locator(
                'button[aria-label="按设备名称或设备 ID 搜索"]'
            ).first
            trigger.wait_for()
            if trigger.get_attribute("aria-expanded") != "true":
                trigger.click()
        search.wait_for()
        search.fill(name)
        scope.get_by_role("option").filter(has_text=name).first.click()

    def replace(document):
        ev("(d)=>shellAcceptance.replaceDocument(d)", document)
        page.wait_for_timeout(320)

    def png(name):
        role("combobox", "PNG 倍率").select_option("1")
        with page.expect_download() as download:
            click("导出 PNG")
        img = Image.open(download.value.path()).convert("RGBA")
        assert img.size == (1280, 720)
        if name:
            download.value.save_as(OUT / f"{label}-{name}.png")
        return img

    def wait(js):
        page.wait_for_function(js, timeout=60000)

    print(label, "start", flush=True)
    try:
        url = f"http://127.0.0.1:{port}"
        page.goto(
            url + "/shell-acceptance.html" + ("?dark" if variant == "dark" else ""),
            timeout=90000,
        )
        wait("window.shellAcceptance?.stages().length === 1")
        source = doc()
        assert source["schemaVersion"] == 5
        assert (
            source["dataSources"]["connections"]["local-iot-mock"]["baseUrl"]
            == url + "/local-api"
        )
        empty = copy.deepcopy(source)
        pump = node_by_id(empty, "pump")
        pump["businessData"]["dataBindings"] = []
        empty["nodes"] = [pump]
        empty["dataSources"] = {"connections": {}, "bindings": {}}
        replace(empty)
        select("pump")
        click("去配置数据源")
        expect(page.locator('[data-panel-view="data"]')).to_be_visible()
        shot("setup")
        print(label, "setup")
        page.reload(timeout=90000)
        wait("window.shellAcceptance?.stages().length === 1")
        draft = copy.deepcopy(source)
        del draft["dataSources"]["bindings"]["pump"]
        node_by_id(draft, "pump")["businessData"]["dataBindings"] = []
        replace(draft)
        select("pump")
        expect(role("combobox", "数据源")).to_have_count(0)
        choose("Pump 1")
        assert doc()["dataSources"]["bindings"]["pump"]["deviceId"] == "pump-1"
        for name in ["温度", "压力", "运行状态"]:
            role("checkbox", name).check()
        pos = [(i["relativeVisual"]["x"], i["relativeVisual"]["y"]) for i in points()]
        assert len(set(pos)) == 3
        print(label, pos)
        click("适配画布")
        page.wait_for_timeout(350)

        def coords():
            return ev(
                """id=>{
              const stage=shellAcceptance.stages()[0], b=stage.container().getBoundingClientRect()
              const r=stage.find('Text').find(t=>t.getAttr('bindingId')===id).getClientRect()
              return [b.x+r.x+r.width/2,b.y+r.y+r.height/2]
            }""",
                points()[0]["id"],
            )

        x, y = coords()
        page.mouse.move(x, y)
        wait(
            "shellAcceptance.stages()[0].container().style.cursor==='grab' || getComputedStyle(document.querySelector('.konvajs-content')).cursor==='grab'"
        )
        shot("hover")
        page.mouse.down()
        page.mouse.move(x + 55, y + 125, steps=14)
        page.mouse.up()
        page.wait_for_timeout(250)
        after = points()[0]["relativeVisual"]
        assert (after["x"], after["y"]) != pos[0]
        page.keyboard.press("Delete")
        page.wait_for_timeout(200)
        assert len(points()) == 2
        page.keyboard.press("Control+z")
        page.wait_for_timeout(220)
        assert len(points()) == 3 and points()[0]["relativeVisual"] == after
        page.mouse.click(*coords())
        expect(role("button", "← 返回组件")).to_be_visible()
        role("checkbox", "显示名称").click()
        assert points()[0]["format"]["showLabel"] == False
        page.get_by_text("更多格式与位置", exact=True).click()
        shot("inspector")
        print(label, "inspector")
        selected = png("export")
        select(None)
        clean = png(None)
        # Chrome can round SVG edge pixels differently by one channel level.
        diff = ImageChops.difference(selected, clean).convert("RGB")
        delta = max(high for low, high in diff.getextrema())
        assert delta <= 1, (delta, diff.getbbox())
        page.mouse.click(*coords())
        click("← 返回组件")
        click("更换设备")
        before = points()
        choose("Chiller 1")
        expect(page.get_by_text("以下测点在新设备中未找到", exact=True)).to_be_visible()
        assert points() == before
        click("解除绑定")
        shot("missing")
        click("确认解绑")
        assert points() == [] and "pump" not in doc()["dataSources"]["bindings"]
        page.keyboard.press("Control+z")
        page.wait_for_timeout(220)
        assert (
            points() == before
            and doc()["dataSources"]["bindings"]["pump"]["deviceId"] == "chiller-1"
        )
        page.keyboard.press("Control+z")
        page.wait_for_timeout(220)
        assert doc()["dataSources"]["bindings"]["pump"]["deviceId"] == "pump-1"
        print(label, "unbind")
        select("supply-loop")
        direction = role("region", "方向控制")
        speed = role("region", "速度映射")
        for region, key in [(direction, "runningStatus"), (speed, "temperature")]:
            click("清除", region)
            choose("Pump 1", region)
            role("combobox", "数据项", region).select_option(key)
        for group, name in [("正向值", "运行中"), ("反向值", "离线")]:
            button = role("button", name, role("group", group))
            if button.get_attribute("aria-pressed") == "true":
                button.click()
            button.click()
            expect(button).to_have_attribute("aria-pressed", "true")
        g = geo()
        assert g["flowActiveValues"] == [42] and g["flowReverseValues"] == [17], g
        for key, field in [
            ("flowBinding", "runningStatus"),
            ("flowSpeedBinding", "temperature"),
        ]:
            assert g[key] == {
                "connectionId": "local-iot-mock",
                "deviceId": "pump-1",
                "propertyId": field,
            }
        shot("pipe")
        replies.clear()
        ev('shellAcceptance.setMode("display")')
        temps = """()=>shellAcceptance.stages()[0].find('Text').filter(t=>t.getAttr('bindingId')).map(t=>t.text()).join('|')"""
        wait(f"()=>/\\d+\\.\\d °C/.test(({temps})())")
        offsets = "shellAcceptance.stages()[0].find('Line').filter(t=>t.isVisible() && t.dash().length).map(t=>t.dashOffset())"
        start = ev(offsets)
        initial = ev(temps)
        page.wait_for_function(
            f"old=>JSON.stringify({offsets})!==JSON.stringify(old)", arg=start
        )
        end = ev(offsets)
        assert start != end, (start, end)
        page.wait_for_function(f"old=>({temps})()!==old", arg=initial, timeout=116000)
        assert len(replies) >= 2 and all(code == 200 for code in replies), replies
        final = ev(temps)
        shot("display")
        print(label, "display", initial, final, start, end)
        ev('shellAcceptance.setMode("edit")')
        for version in [3, 4]:
            old = copy.deepcopy(source)
            old["schemaVersion"] = version
            if version == 3:
                del old["dataSources"]
            chiller = node_by_id(old, "chiller")
            chiller["runtimeStyle"] = {
                "visualRules": [{"target": "blink", "propertyId": "power"}]
            }
            chiller["businessData"]["deviceInfo"] = {
                "isBound": True,
                "deviceId": "chiller-1",
            }
            pipe = node_by_id(old, "supply-loop")["geometryData"]
            for k in ["flowBinding", "flowSpeedBinding"]:
                pipe.pop(k)
                pipe[k + "Key"] = "pump-1:temperature"
            click("文档")
            with page.expect_file_chooser() as chooser:
                role("menuitem", "导入 JSON").click()
            chooser.value.set_files(
                {
                    "name": f"v{version}.json",
                    "mimeType": "application/json",
                    "buffer": json.dumps(old).encode(),
                }
            )
            expect(page.get_by_text("导入成功", exact=False).first).to_be_visible()
            migrated = doc()
            assert migrated["schemaVersion"] == 5
            assert all(
                k not in json.dumps(migrated)
                for k in [
                    "deviceInfo",
                    "runtimeStyle",
                    "flowBindingKey",
                    "flowSpeedBindingKey",
                ]
            )
            assert points() == (
                []
                if version == 3
                else node_by_id(source, "pump")["businessData"]["dataBindings"]
            )
            if version == 4:
                assert migrated["dataSources"] == source["dataSources"]
            shot("v" + str(version))
        assert not errors, errors
        print(label, "PASS")
        return dict(
            framework=framework,
            layout=variant,
            width=width,
            positions=pos,
            drag=after,
            maxPngDelta=delta,
            offsets=[start, end],
            values=[initial, final],
            errors=errors,
        )
    except Exception:
        print(page.locator("body").inner_text()[-520:], errors)
        page.screenshot(path=OUT.parent / "failure.png")
        raise
    finally:
        page.close()


if __name__ == "__main__":
    results = []
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=CHROME)
        for variant, width in [("narrow", 990), ("dark", 1620), ("light", 1680)]:
            for framework, port in [("vue", 5173), ("react", 5174)]:
                if len(sys.argv) > 1 and framework + "-" + variant not in sys.argv[1:]:
                    continue
                results.append(check(browser, framework, port, variant, width))
        if len(results) == 6:
            (OUT / "results.json").write_text(
                json.dumps(
                    dict(chrome=browser.version, results=results),
                    ensure_ascii=False,
                    indent=2,
                )
                + "\n",
                encoding="utf-8",
            )
        browser.close()
