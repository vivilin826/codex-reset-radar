"""Publish stable RSS items for confirmed resets and public announcements."""
import json
from datetime import datetime
from email.utils import format_datetime
from pathlib import Path
import xml.etree.ElementTree as ET

root = Path(__file__).resolve().parents[1]
site = 'https://vivilin826.github.io/codex-reset-radar/'
channel = ET.Element('channel')
for tag, value in [('title', 'Codex 重置雷达'), ('link', site), ('description', '全局重置与重置卡的预告及确认记录')]:
    ET.SubElement(channel, tag).text = value
data = json.loads((root / 'data/radar.json').read_text())
for event in sorted(data['events'], key=lambda row: row['published_at'], reverse=True):
    if event['status'] not in {'announced', 'confirmed'}:
        continue
    item = ET.SubElement(channel, 'item')
    ET.SubElement(item, 'guid', isPermaLink='false').text = f"{event['id']}:{event['status']}"
    ET.SubElement(item, 'title').text = event['title']
    ET.SubElement(item, 'link').text = event['source_url']
    ET.SubElement(item, 'description').text = event['summary']
    stamp = datetime.fromisoformat(event['published_at'].replace('Z', '+00:00'))
    ET.SubElement(item, 'pubDate').text = format_datetime(stamp)
rss = ET.Element('rss', version='2.0')
rss.append(channel)
ET.ElementTree(rss).write(root / 'feed.xml', encoding='utf-8', xml_declaration=True)
