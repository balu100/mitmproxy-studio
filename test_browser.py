"""Chromium workflow regression, using a local Studio server by default."""

import argparse
from contextlib import contextmanager
import json
import os
from pathlib import Path
import shutil
import tempfile
import threading
from http.server import ThreadingHTTPServer

import server
from studio_core import preview

ROOT = Path(__file__).resolve().parent


@contextmanager
def studio_url(page, worker_routes):
    if worker_routes:
        url = 'http://127.0.0.1:38765'

        def route_request(route):
            path = route.request.url.removeprefix(url)
            if path == '/':
                html = (ROOT / 'index.html').read_text(encoding='utf-8')
                route.fulfill(content_type='text/html', body=html.replace('__STUDIO_TOKEN__', 'browser-test'))
            elif path in server.ASSETS:
                filename, mime = server.ASSETS[path]
                route.fulfill(content_type=mime, body=(ROOT / filename).read_bytes())
            elif path == '/api':
                try:
                    value = server.isolated(route.request.post_data_json)
                except ValueError as error:
                    route.fulfill(status=400, json={'error': str(error)})
                else:
                    route.fulfill(json=value)
            elif path == '/api/status':
                route.fulfill(json={'connected': False, 'status': {}, 'revision': None})
            elif path == '/api/history':
                route.fulfill(json={'entries': []})
            else:
                route.fulfill(status=404)

        page.route(url + '/**', route_request)
        yield url
        return

    with tempfile.TemporaryDirectory() as runtime, ThreadingHTTPServer(('127.0.0.1', 0), server.Handler) as http:
        server.RUNTIME = Path(runtime)
        thread = threading.Thread(target=http.serve_forever, daemon=True)
        thread.start()
        try:
            yield f'http://127.0.0.1:{http.server_port}'
        finally:
            http.shutdown()
            thread.join()


def verify(page, url, expect):
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('console', lambda message: errors.append(message.text) if message.type == 'error' else None)
    page.on('dialog', lambda dialog: dialog.accept())
    page.goto(url)
    expect(page).to_have_title('mitmproxy Studio')
    expect(page.locator('#yamlStatus')).to_have_text('Configuration is valid')

    def button(name):
        return page.get_by_role('button', name=name, exact=True)

    button('Add rule').click()
    expect(page.locator('#rawPreview')).to_contain_text('is_special')
    expect(page.locator('#yamlStatus')).to_contain_text('Draft YAML')
    screenshot = os.environ.get('STUDIO_SCREENSHOT')
    if screenshot:
        page.screenshot(path=screenshot)
    page.locator('#inspectSample').click()
    page.locator('#sample').fill('{"is_special" :\tfalse, "label":"árvíz 🙂"}')
    expect(page.locator('#testResult')).to_have_text('{"is_special":true, "label":"árvíz 🙂"}')
    button('Save rule').click()
    expect(page.locator('#draftError')).to_contain_text('Rule saved.')
    page.locator('#tabYaml').click()
    with page.expect_download() as downloaded:
        button('Export YAML').click()
    assert 'is_special' in downloaded.value.path().read_text(encoding='utf-8')
    page.reload()
    expect(page.locator('#rules')).to_contain_text('is_special')

    button('Regex laboratory').click()
    expect(page.locator('#labStatus')).to_contain_text('2 matches')
    assert page.locator('#labMatches mark').count() == 2
    page.locator('#recipe').select_option('2')
    page.locator('#recipeA').fill('theme')
    page.locator('#recipeType').select_option('string')
    page.locator('#useRecipe').click()
    page.locator('#labSample').fill('{"theme":"light"}')
    expect(page.locator('#labStatus')).to_contain_text('1 matches')
    page.locator('#generate').click()
    page.locator('#candidateList button').first.wait_for()
    assert page.locator('#candidateList button').count() >= 2
    button('Regex reference').click()
    expect(page.locator('#exampleList')).to_contain_text('Capture groups')

    button('Nested filters').click()
    expect(page.locator('#groupExpr')).to_contain_text('~m ^POST$')
    page.locator('#groupUse').click()
    expect(page.locator('#rawPreview')).to_contain_text('POST')

    button('HTTP playground').click()
    page.locator('#simulate').click()
    expect(page.locator('#httpStatus')).to_contain_text('Offline model')
    page.locator('#caseName').fill('Fixture response')
    page.locator('#caseValue').fill('{"temperature":20,"theme":"light"}')
    page.locator('#saveCase').click()
    page.locator('#runCases').click()
    expect(page.locator('#suiteStatus')).to_contain_text('0 errors')
    assert any(value in page.locator('#suiteStatus').inner_text() for value in ('1 passed', '1 incomplete'))
    page.reload()
    button('HTTP playground').click()
    expect(page.locator('#caseList')).to_contain_text('Fixture response')
    page.locator('#caseList').get_by_role('button', name='Load').click()
    expect(page.locator('#caseName')).to_have_value('Fixture response')
    with page.expect_download() as exported:
        button('Save project').click()
    project = json.loads(exported.value.path().read_bytes())
    assert project['fixtures'][0]['expect']['kind'] == 'json'
    page.locator('summary').filter(has_text='Create a rule from response JSON').click()
    page.locator('#httpTree button').filter(has_text='/temperature').click()
    page.locator('#httpNew').fill('25')
    page.locator('#httpCreate').click()
    expect(page.locator('#rawPreview')).to_contain_text('/temperature')

    button('Profiles & history').click()
    page.locator('#profileName').fill('QA fixture')
    page.locator('#profileSave').click()
    expect(page.locator('#profileList')).to_contain_text('QA fixture')
    button('Example library').click()
    examples = page.evaluate("""
      () => examples.map(example => ({
        id: example.id, kind: example.kind, sample: example.sample,
        compiled: compile({...defaultDraft(example.kind), ...clone(example)}, example.kind)
      }))
    """)
    assert len(examples) == 100
    for example in examples:
        item = {'kind': example['kind'], 'sample': example['sample']}
        item['rule' if item['kind'] == 'advanced' else 'raw'] = example['compiled']
        assert preview(item)['count'] != 0, example['id']

    button('Compare JSON').click()
    page.locator('#batchHost').fill('api.example.test/v1')
    page.locator('#batchMode').select_option('native')
    expect(page.locator('#batchChanges')).to_contain_text('/temperature')
    page.locator('#batchAdd').click()
    expect(page.locator('#rules')).to_contain_text('temperature')

    button('Body replacements').click()
    page.set_viewport_size({'width': 390, 'height': 844})
    button('Add rule').click()
    assert page.evaluate('document.documentElement.scrollWidth') == 390
    assert not errors, errors
    print(f'Browser workflow passed at desktop and mobile sizes; {len(examples)} recipe previews checked.')


def main():
    from playwright.sync_api import expect, sync_playwright

    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--worker-routes', action='store_true', help='Use real preview workers with browser routes when localhost is unavailable.')
    args = cli.parse_args()
    with sync_playwright() as pw:
        executable = os.environ.get('CHROMIUM_PATH') or shutil.which('chromium')
        browser = pw.chromium.launch(executable_path=executable)
        try:
            page = browser.new_page(viewport={'width': 1536, 'height': 1024})
            with studio_url(page, args.worker_routes) as url:
                verify(page, url, expect)
        finally:
            browser.close()


if __name__ == '__main__':
    main()
