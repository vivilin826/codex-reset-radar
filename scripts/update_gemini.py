"""Discover reset notices, then validate the Antigravity team's X post via FxEmbed."""

import datetime as dt
import re

ARCHIVE = 'https://resetgemini.com/data/resets.json'
POST_API = 'https://api.fxtwitter.com/status/'
AUTHORS = {'antigravity', '_mohansolo', '_anshulr', 'kevinhou22'}
# Older posts are covered by the reviewed launch archive in data/gemini.json.
MONITOR_AFTER = dt.datetime(2026, 12, 24, 22, 54, 34, tzinfo=dt.timezone.utc)
RESET_TEXT = re.compile(
    r'\breset(?:ting)?\b[^.!?]{0,90}\bgemini\b[^.!?]{0,30}\b(?:quota|usage|limits?)\b'
    r'|\bgemini\b[^.!?]{0,30}\b(?:quota|usage|limits?)\b[^.!?]{0,60}\breset\b', re.I,
)
HYPOTHETICAL = re.compile(r"\b(?:might|may|could|won.t|not|never|should|if|scheduled)\b", re.I)
ANTIGRAVITY = re.compile(r'\b(?:antigravity|agy)\b', re.I)


def archive_candidate(record):
    if not isinstance(record, dict) or record.get('product') != 'antigravity' or record.get('kind') != 'reset':
        return None
    post_id = record.get('id', '')
    source = record.get('source') or {}
    if not isinstance(post_id, str) or not re.fullmatch(r'[0-9]{15,22}', post_id) or not isinstance(source, dict):
        return None
    author = source.get('author', '')
    if not isinstance(author, str) or author.lower() not in AUTHORS:
        return None
    author = author.lower()
    if source.get('type') != 'x_post' or source.get('url') != f'https://x.com/{author}/status/{post_id}':
        return None
    try:
        published = dt.datetime.fromisoformat(record.get('announced_at', ''))
    except (ValueError, TypeError):
        return None
    if published.tzinfo is None or published <= MONITOR_AFTER:
        return None
    return post_id, author, published


def verified_notice(candidate, get_json):
    post_id, author, expected_time = candidate
    payload = get_json(POST_API + post_id)
    post = payload.get('tweet') if isinstance(payload, dict) else None
    if not isinstance(post, dict) or post.get('id') != post_id:
        raise ValueError('X post could not be matched')
    profile = post.get('author') or {}
    if not isinstance(profile, dict) or str(profile.get('screen_name', '')).lower() != author:
        raise ValueError('X author could not be matched')
    timestamp = post.get('created_timestamp')
    if not isinstance(timestamp, int) or abs(timestamp - expected_time.timestamp()) > 60:
        raise ValueError('X post timestamp could not be matched')
    body = post.get('text')
    if not isinstance(body, str) or not body.strip():
        raise ValueError('X post text could not be read')
    match = RESET_TEXT.search(body)
    if not match or (author != 'antigravity' and not ANTIGRAVITY.search(body)):
        return None
    # Avoid recaps, conditionals, and ordinary scheduled quota refreshes.
    prefix = re.split(r'\n|[.!?]\s', body[:match.start()])[-1]
    if HYPOTHETICAL.search(prefix + match.group()) or re.search(r'\b(?:weekly|every)\b', match.group(), re.I):
        return None
    words = match.group().split()
    excerpt = ' '.join(words[:10]) + ('…' if len(words) > 10 else '')
    return {
        'id': post_id,
        'author': author,
        'published_at': dt.datetime.fromtimestamp(timestamp, dt.timezone.utc).isoformat(),
        'title': 'Antigravity 发布 Gemini 额度重置消息',
        'summary': '具体适用范围请查看团队原帖。个人额度和刷新时间可在 Antigravity 用量页核对。',
        'status': 'announced',
        'excerpt': excerpt,
        'source_url': f'https://x.com/{author}/status/{post_id}',
    }


def refresh_gemini(data, get_json, checked_at):
    snapshot = data.setdefault('gemini', {'posts': [], 'pipeline': {}})
    pipeline = snapshot['pipeline']
    pipeline['last_attempt_at'] = checked_at
    try:
        archive = get_json(ARCHIVE)
        entries = archive.get('data') if isinstance(archive, dict) else None
        if not isinstance(entries, list) or not entries or not all(isinstance(item, dict) for item in entries):
            raise ValueError('unexpected discovery feed')
    except (OSError, RuntimeError, ValueError) as error:
        pipeline['state'] = 'error'
        print(f'WARNING: Gemini discovery unavailable ({type(error).__name__}); kept previous posts')
        return

    posts = {post['id']: post for post in snapshot['posts']}
    reviewed = set(snapshot.get('reviewed_ids', ())) | posts.keys()
    candidates = [candidate for entry in entries if (candidate := archive_candidate(entry)) and candidate[0] not in reviewed]
    candidates.sort(key=lambda candidate: candidate[2], reverse=True)
    failed = False
    for candidate in candidates:
        if candidate[0] in reviewed:
            continue
        try:
            post = verified_notice(candidate, get_json)
        except (OSError, RuntimeError, ValueError) as error:
            failed = True
            print(f'WARNING: Gemini X post {candidate[0]} unavailable ({type(error).__name__})')
            continue
        reviewed.add(candidate[0])
        if post:
            posts[post['id']] = post
    snapshot['reviewed_ids'] = sorted(reviewed)
    snapshot['posts'] = sorted(posts.values(), key=lambda post: post['published_at'], reverse=True)
    pipeline['state'] = 'degraded' if failed else 'ok'
    if not failed:
        pipeline['last_success_at'] = checked_at

