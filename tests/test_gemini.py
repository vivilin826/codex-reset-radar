import datetime as dt
import unittest
from unittest.mock import Mock

from scripts.update_gemini import ARCHIVE, POST_API, refresh_gemini


class GeminiTest(unittest.TestCase):
    def setUp(self):
        self.time = '2026-12-26T00:00:00+00:00'
        self.post_id = '2136604429411463168'
        self.author = '_mohansolo'
        self.post_url = f'https://x.com/{self.author}/status/{self.post_id}'
        self.archive = {'data': [{
            'id': self.post_id, 'kind': 'reset', 'product': 'antigravity',
            'announced_at': self.time,
            'source': {'type': 'x_post', 'author': self.author, 'url': self.post_url},
        }]}
        self.mirror = {'tweet': {
            'id': self.post_id, 'author': {'screen_name': self.author},
            'created_timestamp': int(dt.datetime.fromisoformat(self.time).timestamp()),
            'text': 'We are resetting Gemini quota on Antigravity for the holiday.',
        }}
        self.checked = '2026-12-26T00:17:00Z'
        self.data = {}

    def test_publishes_one_attributed_announcement_and_advances_check_with_no_news(self):
        get_json = Mock(side_effect=[self.archive, self.mirror, self.archive])
        refresh_gemini(self.data, get_json, self.checked)
        refresh_gemini(self.data, get_json, '2026-12-26T01:17:00Z')
        result = self.data['gemini']
        self.assertEqual(get_json.call_count, 3)
        get_json.assert_any_call(POST_API + self.post_id)
        self.assertEqual(len(result['posts']), 1)
        self.assertEqual(result['posts'][0]['status'], 'announced')
        self.assertEqual(result['posts'][0]['source_url'], self.post_url)
        self.assertEqual(result['pipeline']['last_success_at'], '2026-12-26T01:17:00Z')

    def test_discovery_outage_retains_known_post_and_last_success(self):
        refresh_gemini(self.data, Mock(side_effect=[self.archive, self.mirror]), self.checked)
        refresh_gemini(self.data, Mock(side_effect=OSError()), '2026-12-26T01:17:00Z')
        result = self.data['gemini']
        self.assertEqual(len(result['posts']), 1)
        self.assertEqual(result['pipeline']['state'], 'error')
        self.assertEqual(result['pipeline']['last_success_at'], self.checked)

    def test_ignores_false_or_hypothetical_announcements(self):
        self.mirror['tweet']['text'] = 'We might reset Gemini quota on Antigravity.'
        refresh_gemini(self.data, Mock(side_effect=[self.archive, self.mirror]), self.checked)
        self.assertEqual(self.data['gemini']['posts'], [])

    def test_rejects_a_mismatched_post_author_and_retries_later(self):
        self.mirror['tweet']['author']['screen_name'] = 'other'
        refresh_gemini(self.data, Mock(side_effect=[self.archive, self.mirror]), self.checked)
        self.assertEqual(self.data['gemini']['pipeline']['state'], 'degraded')
        self.assertEqual(self.data['gemini']['posts'], [])
        self.mirror['tweet']['author']['screen_name'] = self.author
        refresh_gemini(self.data, Mock(side_effect=[self.archive, self.mirror]), self.checked)
        self.assertEqual(len(self.data['gemini']['posts']), 1)

    def test_policy_only_feed_does_not_fetch_an_x_post(self):
        self.archive['data'][0]['kind'] = 'policy'
        get_json = Mock(return_value=self.archive)
        refresh_gemini(self.data, get_json, self.checked)
        get_json.assert_called_once_with(ARCHIVE)
        self.assertEqual(self.data['gemini']['posts'], [])
