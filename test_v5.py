import importlib.util
import re
import unittest
from pathlib import Path
from studio_core import parse_yaml
from studio_v5 import render_roundtrip, regex_lab, candidates, simulate, audit, version, verify_fixture

FIXTURE=dict(url='https://api.example.test/items',method='GET',status=200,request_headers=[['Accept','application/json']],response_headers=[['Content-Type','application/json']],request_body='old',response_body='old')

class StudioV5Tests(unittest.TestCase):
    @unittest.skipUnless(importlib.util.find_spec('ruamel'), 'install requirements.txt for YAML comment preservation')
    def test_roundtrip_comments(self):
        source='# note\nfoo: true # keep\nmodify_body:\n  - "|x|y" # first\n'
        cfg={'foo':True,'modify_body':['|x|y','|z|a']}
        rendered,notes=render_roundtrip(cfg,source)
        self.assertEqual(parse_yaml(rendered),cfg)
        self.assertIn('# note',rendered);self.assertIn('# keep',rendered);self.assertIn('# first',rendered);self.assertFalse(notes)
    def test_roundtrip_anchor_change(self):
        cfg={'a':{'x':2},'b':{'x':1}}
        result,notes=render_roundtrip(cfg,'a: &a {x: 1}\nb: *a\n')
        self.assertEqual(parse_yaml(result),cfg)
    def test_lab_literal(self):
        r=regex_lab(dict(pattern=r'(a)(b)',sample='ab ab',replacement=r'\g<1>'))
        self.assertEqual(r['output'],r'\g<1> \g<1>');self.assertEqual(r['count'],2);self.assertEqual(r['matches'][0]['groups'],['a','b'])
    def test_lab_capture(self):
        r=regex_lab(dict(pattern=r'(?P<key>\w+)=\d+',sample='item=12',replacement=r'\g<key>=99',capture=True))
        self.assertEqual(r['output'],'item=99');self.assertEqual(r['matches'][0]['named'],{'key':'item'})
    def test_lab_dotall(self):
        self.assertEqual(regex_lab(dict(pattern='a.b',sample='a\nb',dotall=False))['count'],0)
        self.assertEqual(regex_lab(dict(pattern='a.b',sample='a\nb',dotall=True))['count'],1)
    def test_lab_unicode_mode(self):
        self.assertEqual(regex_lab(dict(pattern=r'\w+',sample='árvíz',bytes=False))['count'],1)
        self.assertEqual(regex_lab(dict(pattern=r'\w+',sample='árvíz',bytes=True))['count'],2)
    def test_lab_invalid(self):
        with self.assertRaises(re.error):regex_lab(dict(pattern='[',sample='text'))

    def test_lab_byte_ranges_cover_unicode_characters(self):
        result = regex_lab(dict(pattern=r'\xc3|\xf0', sample='aé🙂z'))
        self.assertEqual([(m['start'], m['end']) for m in result['matches']], [(1, 2), (2, 3)])

    def test_fixture_json_comparison(self):
        flow = {**FIXTURE, 'response_body': '{"b":1,"a":[true]}'}
        data = dict(config={}, flow=flow, expect=dict(kind='json', value='{"a":[true],"b":1.0}'))
        self.assertEqual(verify_fixture(data)['outcome'], 'pass')
        data['expect']['value'] = '{"a":[1],"b":1}'
        self.assertEqual(verify_fixture(data)['outcome'], 'fail')

    def test_fixture_incomplete_never_passes(self):
        data = dict(config={'modify_body': ['|old|@fixture.txt']}, flow=FIXTURE,
                    expect=dict(kind='body', value='old'))
        self.assertEqual(verify_fixture(data)['outcome'], 'incomplete')

    def test_fixture_block_status(self):
        data = dict(config={'block_list': ['|~all|503']}, flow=FIXTURE,
                    expect=dict(kind='status', value='503'))
        self.assertEqual(verify_fixture(data)['outcome'], 'pass')
        data['config']['block_list'] = ['|~all|444']
        self.assertEqual(verify_fixture(data)['outcome'], 'fail')

    def test_disabled_intercept_does_not_match(self):
        result = simulate(dict(config={'intercept': '~all', 'intercept_active': False}, flow=FIXTURE))
        self.assertFalse(result['events'])

    def test_invalid_fixture_status(self):
        with self.assertRaisesRegex(ValueError, 'Fixture status'):
            simulate(dict(config={}, flow={**FIXTURE, 'status': True}))
    def test_candidates(self):
        r=candidates(dict(positive=['item-123','item-4567'],negative=['item-x','order-123']))
        self.assertGreaterEqual(len(r['candidates']),2)
        for c in r['candidates']:
            self.assertTrue(re.fullmatch(c['pattern'],'item-123'));self.assertFalse(re.fullmatch(c['pattern'],'item-x'))
    def test_candidates_conflict(self):
        self.assertEqual(candidates(dict(positive=['same'],negative=['same']))['candidates'],[])
    def test_pipeline(self):
        r=simulate(dict(config={'modify_body':['|old|middle','|middle|new'],'modify_headers':['|X-Example|one','|X-Example|two']},flow=FIXTURE))
        self.assertEqual(r['flow']['response_body'],'new');self.assertEqual(r['flow']['request_body'],'new');self.assertEqual(r['flow']['response_headers'][-2:],[['X-Example','one'],['X-Example','two']]);self.assertEqual(FIXTURE['response_body'],'old')
    def test_file_is_not_read(self):
        r=simulate(dict(config={'modify_body':['|old|@/etc/passwd']},flow=FIXTURE))
        self.assertEqual(r['flow']['response_body'],'old');self.assertTrue(r['incomplete'])
    def test_block_pipeline(self):
        r=simulate(dict(config={'block_list':['|~all|503'],'modify_body':['|old|new']},flow=FIXTURE))
        self.assertEqual(r['blocked'],503);self.assertEqual(r['flow']['response_body'],'old')
    def test_no_guessing_filters(self):
        if version():self.skipTest('mitmproxy available; covered by upstream integration')
        r=simulate(dict(config={'modify_body':['|~s|old|new']},flow=FIXTURE));self.assertTrue(r['incomplete']);self.assertEqual(r['flow']['response_body'],'old')
    def test_conflict_audit(self):
        notes=audit({'modify_body':['|x|y','|x|z','|x|z','|(a+)+|x']})
        self.assertTrue(any('duplicate' in n for n in notes));self.assertTrue(any('different replacement' in n for n in notes));self.assertTrue(any('nested repetition' in n for n in notes))
    def test_upstream_filter(self):
        if not version():self.skipTest('mitmproxy not installed')
        r=simulate(dict(config={'modify_body':['|~s & ~d ^api\\.example\\.test$|old|new']},flow=FIXTURE));self.assertEqual(r['flow']['response_body'],'new');self.assertEqual(r['flow']['request_body'],'old');self.assertFalse(r['incomplete'])

if __name__=='__main__':unittest.main()
