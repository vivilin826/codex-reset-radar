"""Apply hand-reviewed evidence from reviews.json: NEVER automate event fulfillment guesses."""
import json,pathlib,re,sys
def source_link_matches(approval, post, source_id):
    approved_url = approval.get('source_url')
    cached_url = post.get('url')
    if approved_url and approved_url == cached_url:
        return True
    # A reviewed archive observation can be refreshed to its canonical X URL
    # by the collector. Only accept this exact same-ID pair, never promote it.
    return (
        approval.get('status') == 'observed'
        and isinstance(source_id, str)
        and re.fullmatch(r'\d{12,22}', source_id) is not None
        and str(post.get('id')) == source_id
        and approved_url == f'https://tibo.txyxt.dpdns.org/history/{source_id}.html'
        and cached_url == f'https://x.com/thsottiaux/status/{source_id}'
    )

root=pathlib.Path(__file__).resolve().parents[1]
p=root/'data/radar.json'; r=root/'reviews.json'
obj=json.loads(p.read_text());reviews=json.loads(r.read_text())
posts=obj.get('source_posts',{})
for approval in reviews.get('approved',[]):
    pid=approval['id']
    source_id = approval.get('source_post_id', pid)
    if source_id not in posts:raise ValueError('missing source post '+source_id)
    post=posts[source_id]
    if approval['status'] not in ('announced','confirmed','observed'):raise ValueError('invalid status')
    if approval['type'] not in ('announcement','banked','global','partial'):raise ValueError('invalid type')
    if not source_link_matches(approval, post, source_id):raise ValueError('source link mismatch: '+source_id)
    existing=next((x for x in obj['events'] if str(x['id'])==pid),None)
    event={'id':pid,'title':approval['title'],'type':approval['type'],
       'type_label':approval['type_label'],'status':approval['status'],
       'status_label':approval['status_label'],'published_at':post['published_at'],
       'effective_at':approval.get('effective_at'),'summary':approval['summary'],
       'source_url':approval['source_url']}
    if 'deadline_at' in approval:
        event['deadline_at'] = approval['deadline_at']
    if existing:existing.update(event)
    else:obj['events'].insert(0,event)
if reviews.get('approved'):
    from auto_review import project
    project(obj, obj['events'])
# Optional manual projection—approved forecast and completion must be independently justified.
projection=reviews.get('homepage')
if projection:
    for key in ('forecast','status','last_reset','advice'):
        if key in projection:obj[key]=projection[key]
p.write_text(json.dumps(obj,ensure_ascii=False,indent=2)+'\n')
print('Applied',len(reviews.get('approved',[])),'reviewed events')
