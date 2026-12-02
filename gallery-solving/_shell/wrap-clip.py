# Wrap a talk clip (demos/<name>/main.ts) as `export function build(env)` for _shell/clip.ts.
# usage: python3 wrap-clip.py <demos/name/main.ts> <out.ts>
import re, sys
src = open(sys.argv[1]).read()
lines = src.split('\n')
# split header comment + imports from body
i = 0
imports = []
body_start = None
in_import = False
for n, l in enumerate(lines):
    if in_import:
        imports.append(l)
        if ';' in l: in_import = False
        continue
    if l.startswith('import '):
        imports.append(l)
        if ';' not in l: in_import = True
        continue
    if imports and l.strip() and not l.startswith('import ') and not l.startswith('//') and not l.startswith(' *') and not l.startswith('/*'):
        body_start = n
        break
head_end = min(k for k, l in enumerate(lines) if l.startswith('import '))
header = '\n'.join(lines[:head_end])
fixed = []
for l in imports:
    m = re.match(r"import \{([^}]*)\} from '@';", l)
    if m:
        names = [x.strip() for x in m.group(1).split(',') if x.strip()]
        keep = [x for x in names if x not in ('createStage', 'createUI')]
        if keep: fixed.append("import { %s } from '@/style';" % ', '.join(keep))
        continue
    fixed.append(l)
body = '\n'.join(lines[body_start:])
body = '\n'.join(('  ' + l) if l else l for l in body.split('\n'))
out = header + '\n' + '\n'.join(fixed) + "\nimport type { ClipEnv } from '../_shell/clip';\n\n// Wrapped for the gallery page (" + sys.argv[1].split('rendering-talk-visuals/')[-1] + ", otherwise as written).\nexport function build(env: ClipEnv): void {\n  const { createStage, createUI } = env;\n" + body + '\n}\n'
open(sys.argv[2], 'w').write(out)
