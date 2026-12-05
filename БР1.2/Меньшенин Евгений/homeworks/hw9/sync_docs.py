"""Copy canonical contracts into the MkDocs site; never edit generated copies."""
from pathlib import Path
import shutil

here = Path(__file__).resolve().parent
student = here.parents[1]
assets = here / 'docs' / 'assets'
assets.mkdir(parents=True, exist_ok=True)
for name in ('public-api.yaml', 'internal-api.yaml'):
    shutil.copyfile(student / 'labs/lab2/openapi' / name, assets / name)
shutil.copyfile(here / 'restaurant-cloud.postman_collection.json', assets / 'postman.json')
