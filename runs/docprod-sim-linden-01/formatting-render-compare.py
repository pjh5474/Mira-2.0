import json
import pathlib
import sys
import pypdfium2
from PIL import ImageChops

root = pathlib.Path(__file__).parent
base, revised, label = sys.argv[1:]
docs = [pypdfium2.PdfDocument(root / name) for name in [base, revised]]
counts = [len(doc) for doc in docs]
assert counts == [1, 1], counts
pages = [doc[0] for doc in docs]
images = [page.render(scale=2).to_pil().convert('RGB') for page in pages]
assert images[0].size == images[1].size
for name, image in zip(('initial', 'revised'), images):
    image.save(root / f'formatting-{label}-{name}-page-1.png')
bbox = ImageChops.difference(*images).getbbox()
summary = {'pageCounts': counts, 'pageImageSize': images[0].size, 'renderedDifferenceBox': bbox}
(root / f'formatting-{label}-render-comparison.json').write_text(json.dumps(summary, indent=2) + '\n', encoding='utf-8')
print(summary)
