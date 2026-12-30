"""Extract the Ruby Sun reference data only. Originals are read-only."""
import hashlib
import json
from pathlib import Path
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parent
ARCHIVE = ROOT / 'data' / 'images'
OUTPUT = ROOT.parent / 'frontend' / 'rubySun.json'


def program(path):
    root = ET.parse(path).getroot()
    for node in root.iter():
        node.tag = node.tag.split('}')[-1]
        node.attrib = {k.split('}')[-1]: v for k, v in node.attrib.items()}
    refs = {n.get('Id'): n.text for n in root.iter() if n.get('Id')}

    def pairs(key):
        return [(k.text or refs[k.get('Ref')], v) for k, v in root.find(key+'/KeyValuePairs')]

    limits = dict(pairs('QualityCategoryThresholdValues'))
    if root.findtext('name') != 'Ruby Sun' or root.findtext('nbQualityCategories') != '4':
        raise ValueError(f'Unexpected program in {path}')
    rules = []
    for index, (name, enabled) in enumerate(pairs('IsDefectActive')):
        if enabled.text != 'true':
            continue
        if not name.endswith('AISegmentation_Area'):
            raise ValueError(f'Unsupported active measure {name}')
        values = [int(v.text) for v in limits[name]]
        # Q4 is the last category. Never interpret the terminal sentinel as Q5.
        rules.append(dict(index=index, name=name.removesuffix('AISegmentation_Area'),
                          limits=[*values[:3], None]))
    if not rules:
        raise ValueError('No grading rules')
    return rules


def main():
    configs = sorted(ARCHIVE.glob('Q[1-5]/program-active*.xml'))
    rules = program(configs[0])
    for path in configs[1:]:
        if program(path) != rules:
            raise ValueError(f'Program changed in {path}. Import separately.')
    seen, records = set(), []
    for path in sorted(ARCHIVE.glob('Q[1-5]/*.json')):
        raw = path.read_bytes()
        digest = hashlib.sha256(raw).digest()
        if digest in seen:
            continue
        seen.add(digest)
        data = json.loads(raw)
        records.append(dict(id=path.stem, recorded=data['qualiteexterne_resultat']+1,
                            values=[data['defectsResult'][r['index']] for r in rules],
                            double=bool(data['doubleFruit'] or data['detectedDouble']),
                            failed=bool(data['processingFailed'])))
    if not records:
        raise ValueError('No reference captures')
    OUTPUT.write_text(json.dumps(dict(rules=rules,records=records),allow_nan=False),encoding='utf8')
    print(f'Checked {len(configs)} programs and extracted {len(records)} distinct records.')


if __name__ == '__main__':
    main()
