from email.message import Message
from io import BytesIO
from types import SimpleNamespace
import unittest
from studio_core import *
from server import Handler, TOKEN, isolated

class StudioTests(unittest.TestCase):
    def test_roundtrip(self):
        x=parse_yaml('listen_port: 9090\ncustom_option:\n  enabled: true\nmodify_body:\n  - \'|~s|foo|bar\'\n')
        self.assertEqual(parse_yaml(dump_yaml(x)),x)
    def test_duplicate(self):
        with self.assertRaises(ValueError): parse_yaml('x: 1\nx: 2')
    def test_nested_keys(self):
        with self.assertRaises(ValueError): parse_yaml('x:\n  1: a')
    def test_native_bytes(self):
        x=preview(dict(kind='modify_body',raw=r'|~s|"debug"\\s*:\\s*false\\b|"debug":true',sample='{ "debug" : false, "other":false }'))
        self.assertEqual(x['output'],'{ "debug":true, "other":false }');self.assertEqual(x['count'],1)
    def test_literal_replacement(self):
        x=preview(dict(kind='modify_body',raw=r'|(foo)|\\g<1>',sample='foo'))
        self.assertEqual(x['output'],r'\g<1>')
    def test_remote_capture(self):
        x=preview(dict(kind='map_remote',raw=r'|^https://example\.test/old/(.*)$|https://example.test/new/\g<1>',sample='https://example.test/old/a'))
        self.assertEqual(x['output'],'https://example.test/new/a')
    def test_separator_in_replacement(self):
        self.assertEqual(split_rule('modify_body','|~s|x|a|b')['replacement'],'a|b')
    def test_header_remove(self):
        x=preview(dict(kind='modify_headers',raw='|~q|X-Test|',sample='X-Test: a\nX-Test: b\nAccept: */*'));self.assertEqual(x['output'],'Accept: */*')
    def test_pointer(self):
        obj={'x/y':{'~':[False,False]},'other':False}
        obj,n=json_replace(obj,'/x~1y/~0/1',False,True);self.assertEqual(n,1);self.assertEqual(obj,{'x/y':{'~':[False,True]},'other':False})
    def test_pointer_type(self):
        self.assertEqual(json_replace({'a':1},'/a',True,False)[1],0)
    def test_capture(self):
        out,n=apply_advanced({'type':'capture','pattern':'(item=)old','replacement':r'\g<1>new'},b'item=old');self.assertEqual((out,n),(b'item=new',1))
    def test_bad_regex(self):
        self.assertTrue(validate_config({'modify_body':['|~s|[|x']})['errors'])
    def test_bad_header(self):
        self.assertTrue(validate_config({'modify_headers':['|~s|Bad Header|x']})['errors'])
    def test_worker(self):
        self.assertEqual(isolated(dict(op='preview',kind='modify_body',raw='|a|b',sample='aaa'))['output'],'bbb')
    def test_worker_unicode_output(self):
        rule = '|old|árvíztűrő 🙂'
        self.assertEqual(isolated(dict(op='preview', kind='modify_body', raw=rule, sample='old'))['output'], 'árvíztűrő 🙂')
    def test_bounded_replacements_match_python(self):
        for expression, replacement, sample in [('x*','-','abxd'), ('(a)?','[\\g<1>]','aba'), ('a|(?=b)','x','ab')]:
            pattern = re.compile(expression)
            self.assertEqual(bounded_sub(pattern, replacement, sample), pattern.subn(replacement, sample))
        with self.assertRaisesRegex(ValueError, 'output exceeds'):
            bounded_sub(re.compile('a'), lambda _: b'x' * 10, 'a', 5)
    def test_json_duplicate_keys_and_invalid_values(self):
        for invalid in ('{"a":1,"a":2}', 'NaN', '1e1000'):
            with self.subTest(invalid=invalid), self.assertRaises(ValueError):
                strict_json(invalid)
    def test_json_pointer_compares_nested_types(self):
        self.assertEqual(json_replace({'a':[True]},'/a',[1],[],False)[1], 0)
        self.assertEqual(json_replace({'a':[1]},'/a',[1.0],[],False)[1], 1)
    def test_yaml_expansion_is_bounded(self):
        source = ['a0: &a0 [a, a, a, a, a, a, a, a, a, a]']
        for i in range(1, 6):
            source.append(f'a{i}: &a{i} [' + ', '.join([f'*a{i-1}'] * 10) + ']')
        with self.assertRaisesRegex(ValueError, 'expanded size'):
            parse_yaml('\n'.join(source))
    def test_intercept_option_types(self):
        self.assertTrue(validate_config({'intercept':False,'intercept_active':'false'})['errors'])
    def test_block(self):
        self.assertEqual(preview(dict(kind='block_list',raw='|~q|444'))['output'],'If filter matches: close connection')


class RoutingTests(unittest.TestCase):
    def request(self, method, path, *, host='localhost:8765', token='', data=None):
        body = json.dumps(data).encode('ascii') if data is not None else b''
        handler = Handler.__new__(Handler)
        handler.server = SimpleNamespace(server_port=8765)
        handler.path = path
        handler.command = method
        handler.request_version = 'HTTP/1.1'
        handler.requestline = f'{method} {path} HTTP/1.1'
        handler.headers = Message()
        handler.headers['Host'] = host
        handler.headers['X-Studio-Token'] = token
        handler.headers['Content-Length'] = str(len(body))
        handler.rfile = BytesIO(body)
        handler.wfile = BytesIO()
        getattr(handler, f'do_{method}')()
        headers, payload = handler.wfile.getvalue().split(b'\r\n\r\n',1)
        return headers, payload

    def test_application_assets(self):
        headers, html = self.request('GET', '/')
        self.assertIn(b'200 OK', headers)
        self.assertIn(b"script-src 'self'", headers)
        self.assertIn(TOKEN.encode(), html)
        for path, mime in (('/studio.css','text/css'), ('/studio.js','text/javascript'), ('/workbench.js','text/javascript')):
            with self.subTest(path=path):
                headers, payload = self.request('GET', path)
                self.assertIn(b'Content-Type: ' + mime.encode(), headers)
                self.assertGreater(len(payload), 100)

    def test_requests_require_expected_host_and_api_token(self):
        headers, _ = self.request('GET', '/', host='example.test:8765')
        self.assertIn(b'403 Forbidden', headers)
        headers, _ = self.request('POST', '/api', data={'op': 'version'})
        self.assertIn(b'403 Forbidden', headers)
        headers, payload = self.request('POST', '/api', token=TOKEN, data={'op': 'version'})
        self.assertIn(b'200 OK', headers)
        self.assertIn('python', json.loads(payload))


if __name__=='__main__': unittest.main()
