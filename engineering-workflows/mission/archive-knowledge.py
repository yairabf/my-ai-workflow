"""Select regular knowledge files from a mission archive without extracting paths."""
import json, sys, tarfile
files = {}
with tarfile.open(fileobj=sys.stdin.buffer, mode='r|') as tree:
    for item in tree:
        path = item.name
        parts = path.split('/')
        workflow = len(parts) == 3 and parts[:2] == ['.github','workflows'] and path.lower().endswith(('.yaml','.yml'))
        document = path.lower().endswith(('.md','.markdown','.mdx','.rst','.txt')) and not any(p.startswith('.') or p in ('node_modules','vendor','dist','build','coverage') for p in parts)
        if path.startswith(('blueprint/history/','engineering-workflows/mission/blueprint-template/')):
            continue
        if item.isfile() and (document or workflow or path == 'package.json'):
            files[path] = tree.extractfile(item).read().decode('utf-8',errors='replace')
json.dump(files,sys.stdout)
