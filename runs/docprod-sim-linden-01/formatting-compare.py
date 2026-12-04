import hashlib
import json
import pathlib
import xml.etree.ElementTree as ET
from zipfile import ZipFile

root = pathlib.Path(__file__).parent
original = root / 'draft-site-visit-follow-up.docx'
revised = root / 'formatting-site-visit-follow-up-revised.docx'
target = 'Open \u2013 not verified. Human review required.'
expected = 'a641f2491850a2c3a32d5710288bb3982cf7a309342ef39a79364a040738aae7'
w = '{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'
digest = lambda path: hashlib.sha256(path.read_bytes()).hexdigest()

with ZipFile(original) as a, ZipFile(revised) as b:
    assert a.testzip() is None and b.testzip() is None
    assert set(a.namelist()) == set(b.namelist())
    changes = [name for name in a.namelist() if a.read(name) != b.read(name)]
    assert changes == ['word/document.xml'], changes
    original_xml = ET.fromstring(a.read('word/document.xml'))
    revised_xml = ET.fromstring(b.read('word/document.xml'))
    settings = ET.fromstring(b.read('word/settings.xml'))
    assert settings.find(f'.//{w}documentProtection') is None

assert digest(original) == expected
assert [t.text for t in original_xml.iter(w + 't')] == [t.text for t in revised_xml.iter(w + 't')]

def disposition_runs(xml):
    matches = []
    for cell in xml.iter(w + 'tc'):
        for p in cell.findall(w + 'p'):
            runs = p.findall(w + 'r')
            texts = [''.join(node.text or '' for node in run.findall(w + 't')) for run in runs]
            if ''.join(texts) == target:
                matches.append([run for run, value in zip(runs, texts) if value])
    assert len(matches) == 1 and matches[0]
    return matches[0]

def enabled(prop):
    return prop is not None and prop.get(w + 'val', 'true') in ('1', 'true', 'on')

old = disposition_runs(original_xml)
new = disposition_runs(revised_xml)
assert len(old) == len(new)
added = []
for before, after in zip(old, new):
    orig = before.find(w + 'rPr')
    props = after.find(w + 'rPr')
    assert props is not None and enabled(props.find(w + 'b'))
    if orig is not None:
        assert not enabled(orig.find(w + 'b'))
    for name in ('b', 'bCs'):
        prop = props.find(w + name)
        if prop is not None and (orig is None or orig.find(w + name) is None):
            assert enabled(prop)
            added.append(name)
            props.remove(prop)
    if orig is None:
        assert len(props) == 0 and not props.attrib
        after.remove(props)
assert added
assert ET.canonicalize(ET.tostring(original_xml)) == ET.canonicalize(ET.tostring(revised_xml))

summary = {
    'originalSha256': digest(original), 'revisionSha256': digest(revised),
    'changedParts': changes, 'allTextUnchanged': True, 'target': target,
    'boldPropertiesAdded': added, 'allUnrelatedXmlPreserved': True,
    'noDocumentProtection': True, 'originalDigestUnchanged': True
}
with (root / 'formatting-structural-comparison.json').open('x', encoding='utf-8') as stream:
    json.dump(summary, stream, indent=2, ensure_ascii=False)
print(json.dumps(summary))
