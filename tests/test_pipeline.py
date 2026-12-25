import pathlib,sys,unittest
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]/'scripts'))
from update import classify,sane
class PipelineTests(unittest.TestCase):
    def test_future_banked(self):
        self.assertEqual(classify({'text':'Next two days will be resets… banked…'}),('banked','announcement_candidate'))
    def test_confirmed(self):
        self.assertEqual(classify({'text':'Reset all propagated. Enjoy!'}),('global','confirmation_candidate'))
    def test_no_reddit_only(self):
        self.assertEqual(classify({'text':'@someone can I have a reset?'}),('global','context_candidate'))
    def test_id_and_url(self):
        self.assertTrue(sane({'id':'2116405414921384099','url':'https://x.com/thsottiaux/status/2116405414921384099','published_at':'2026-10-31T05:42:26Z','text':'Next two days will be resets… banked…'}))
    def test_fake_url(self):
        self.assertFalse(sane({'id':'2116405414921384099','url':'https://example.com/claim','published_at':'2026-10-31T05:42:26Z','text':'done'}))
if __name__=='__main__':unittest.main()

class AutoReviewTests(unittest.TestCase):
    def seed(self):
        return {
            'events': [{'id': 'M1', 'title': '人工保留事件', 'status': 'fulfilled',
                        'status_label': '已兑现', 'published_at': '2026-10-27T00:00:00Z',
                        'source_url': 'https://x.com/thsottiaux/status/M1', 'auto': False}],
            'predictions': [{'id': 'p1', 'status': 'pending'}],
            'forecast': {}, 'status': {}, 'last_reset': {}, 'advice': {},
            'source_posts': {
                'A': {'id': 'A', 'published_at': '2026-10-28T14:30:00Z',
                      'text': 'It is all propagated. Enjoy some mad codexing',
                      'url': 'https://x.com/thsottiaux/status/A', 'kind_hint': 'global',
                      'candidate_state': 'confirmation_candidate', 'quota_verified': False,
                      'upstream_channel': 'x'},
                'B': {'id': 'B', 'published_at': '2026-10-28T15:00:00Z',
                      'text': 'Confirmed landed across all accounts. Reset completed.',
                      'url': 'https://codex-reset.com/roundup/b', 'kind_hint': 'global',
                      'candidate_state': 'context_candidate', 'quota_verified': False,
                      'upstream_channel': 'timeline'},
                'C': {'id': 'C', 'published_at': '2026-10-28T16:00:00Z',
                      'text': 'Done and dusted',
                      'url': 'https://x.com/thsottiaux/status/C', 'kind_hint': 'banked',
                      'candidate_state': 'confirmation_candidate', 'quota_verified': False,
                      'upstream_channel': 'x'},
            },
            'review_queue': [
                {'id': 'A', 'quota_verified': False},
                {'id': 'C', 'quota_verified': False},
            ],
            'pipeline': {'state': 'ok'},
        }

    def run_auto(self, seed):
        import tempfile, json, auto_review
        from unittest.mock import patch
        with tempfile.TemporaryDirectory() as directory:
            path = pathlib.Path(directory) / 'radar.json'
            path.write_text(json.dumps(seed))
            with patch.object(auto_review, 'DATA', path):
                auto_review.main()
            return json.loads(path.read_text())

    def test_dual_source_confirmed(self):
        actual = self.run_auto(self.seed())
        events = {e['id']: e for e in actual['events']}
        self.assertIn('A', events)
        self.assertEqual(events['A']['status'], 'confirmed')
        self.assertTrue(events['A']['auto'])
        self.assertEqual(events['A']['corroboration_url'],
                         'https://codex-reset.com/roundup/b')
        self.assertTrue(actual['source_posts']['A']['quota_verified'])

    def test_tibo_only_not_confirmed(self):
        actual = self.run_auto(self.seed())
        events = {e['id']: e for e in actual['events']}
        self.assertNotIn('C', events)
        self.assertFalse(actual['source_posts']['C']['quota_verified'])

    def test_manual_event_preserved(self):
        actual = self.run_auto(self.seed())
        manual = [e for e in actual['events'] if e['id'] == 'M1']
        self.assertEqual(len(manual), 1)
        self.assertEqual(manual[0]['status'], 'fulfilled')
        self.assertFalse(manual[0].get('auto'))

    def test_queue_excludes_confirmed(self):
        actual = self.run_auto(self.seed())
        self.assertNotIn('A', [q['id'] for q in actual['review_queue']])
        self.assertIn('C', [q['id'] for q in actual['review_queue']])

    def test_projection_and_stats(self):
        actual = self.run_auto(self.seed())
        self.assertEqual(actual['status']['key'], 'reset')
        self.assertEqual(actual['stats']['doneCount'], 2)
        self.assertEqual(actual['stats']['announcedCount'], 1)

class RetentionTests(unittest.TestCase):
    def run_update(self, failure=False):
        import tempfile,json,update
        from unittest.mock import patch
        seed={'events':[{'id':'old'}],'predictions':[{'id':'p','status':'pending'}],'forecast':{'window':'old'},'status':{'title':'old'},'verified_at':'2026-10-01T00:00:00Z','source_posts':{'old':{'id':'old','candidate_state':'other'}}}
        with tempfile.TemporaryDirectory() as directory:
            path=pathlib.Path(directory)/'radar.json';path.write_text(json.dumps(seed))
            post={'id':'2116405414921384099','url':'https://x.com/thsottiaux/status/2116405414921384099','published_at':'2026-10-31T05:42:26Z','text':'Reset all propagated. Enjoy!'}
            collect = patch.object(update, 'collect', side_effect=RuntimeError('offline')) if failure else patch.object(update, 'collect', return_value=[post])
            with (
                patch.object(update, 'DATA', path),
                patch.object(sys, 'argv', ['update.py']),
                patch.object(update, 'get_json', return_value={'data': [{'kind': 'policy'}]}),
                collect,
            ):
                update.main()
            actual=json.loads(path.read_text())
        for key in ('events','predictions','forecast','status','verified_at'):
            self.assertEqual(actual[key],seed[key])
        return actual
    def test_failure_retains_history(self):
        actual=self.run_update(True);self.assertEqual(actual['pipeline']['state'],'error');self.assertIn('old',actual['source_posts'])
    def test_candidate_never_confirms_reset(self):
        actual=self.run_update();self.assertEqual(actual['pipeline']['state'],'ok');self.assertFalse(actual['review_queue'][0]['quota_verified'])

class ObservationProjectionTests(unittest.TestCase):
    def test_observation_does_not_replace_last_reset_or_count_as_done(self):
        from auto_review import project
        old = {'display': 'previous'}
        data = {'last_reset': old.copy(), 'forecast': {'window': 'stale'}}
        events = [
            {'status': 'confirmed', 'published_at': '2026-12-12T04:09:55Z'},
            {'status': 'observed', 'published_at': '2026-12-19T22:21:11Z',
             'title': '第三方观察', 'summary': '未直核原帖', 'type': 'global'},
        ]
        project(data, events)
        self.assertEqual(data['last_reset'], old)
        self.assertEqual(data['status']['key'], 'observed')
        self.assertEqual(data['stats']['doneCount'], 1)
        self.assertEqual(data['forecast'], {})

class ArchiveObservationReviewTests(unittest.TestCase):
    def test_refresh_archive_observation_keeps_review_and_feed_safe(self):
        import json, shutil, subprocess, tempfile
        root = pathlib.Path(__file__).resolve().parents[1]
        with tempfile.TemporaryDirectory() as directory:
            work = pathlib.Path(directory)
            shutil.copytree(root / 'scripts', work / 'scripts', ignore=shutil.ignore_patterns('__pycache__'))
            (work / 'data').mkdir()
            cache = work / 'data' / 'radar.json'
            pid = '2134413765903069224'
            archive = f'https://tibo.txyxt.dpdns.org/history/{pid}.html'
            canonical = f'https://x.com/thsottiaux/status/{pid}'
            old_post = {'id': pid, 'published_at': '2026-12-19T22:21:11Z',
                        'url': archive, 'upstream_channel': 'archive',
                        'text': 'Back to 100%. What will you do this weekend?'}
            approval = {'id': pid, 'title': '第三方观察', 'summary': '原帖待核',
                        'type': 'global', 'type_label': '观察', 'status': 'observed',
                        'status_label': '第三方观察', 'effective_at': None,
                        'source_url': archive}
            previous = {'id': '2131602423676641488', 'title': 'Previous',
                        'published_at': '2026-12-12T04:09:55Z',
                        'status': 'confirmed', 'summary': 'Confirmed',
                        'source_url': 'https://x.com/thsottiaux/status/2131602423676641488'}
            before = {'source_posts': {pid: old_post}, 'events': [dict(approval, published_at=old_post['published_at']), previous],
                      'last_reset': {'display': '12 月 12 日 12:09'},
                      'stats': {'doneCount': 1}}
            cache.write_text(json.dumps(before))
            (work / 'reviews.json').write_text(json.dumps({'approved': [approval]}))
            fixture = work / 'fixture.json'
            fixture.write_text(json.dumps([{
                'id': pid, 'published_at': old_post['published_at'],
                'text': old_post['text'], 'url': canonical
            }]))
            def run(script, *args, check=True):
                return subprocess.run([sys.executable, str(work / 'scripts' / script), *args],
                                      cwd=work, check=check, capture_output=True, text=True)
            run('update.py', '--fixture', str(fixture))
            refreshed = json.loads(cache.read_text())
            self.assertEqual(refreshed['source_posts'][pid]['url'], canonical)
            run('auto_review.py')
            run('review.py')
            run('build_feed.py')
            actual = json.loads(cache.read_text())
            event = next(e for e in actual['events'] if e['id'] == pid)
            self.assertEqual(event['status'], 'observed')
            self.assertEqual(event['source_url'], archive)
            self.assertIsNone(event['effective_at'])
            self.assertEqual(actual['last_reset'], before['last_reset'])
            self.assertEqual(actual['stats']['doneCount'], before['stats']['doneCount'])
            self.assertNotIn(pid, (work / 'feed.xml').read_text())

            # A mismatch is still a hard failure for an incorrect post or host.
            for wrong in ('https://x.com/thsottiaux/status/2134413765903069225',
                          f'https://example.com/history/{pid}.html'):
                invalid = json.loads(cache.read_text())
                invalid['source_posts'][pid]['url'] = wrong
                cache.write_text(json.dumps(invalid))
                failure = run('review.py', check=False)
                self.assertNotEqual(failure.returncode, 0)
                self.assertIn('source link mismatch: '+pid, failure.stderr)
