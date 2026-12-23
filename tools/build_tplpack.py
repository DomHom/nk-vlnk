#!/usr/bin/env python3
"""Пакує стандартні шаблони (templates/*.xlsx|docx) у js/tpl-pack.js (base64).
Корпоративна мережа може блокувати завантаження файлів Office, а скрипт порталу проходить.
Запускати після кожної зміни шаблону: python3 tools/build_tplpack.py"""
import base64, os, json, hashlib
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
d = os.path.join(root, 'templates'); pack = {}
for n in sorted(os.listdir(d)):
    if n.endswith(('.xlsx', '.docx')):
        pack[n] = base64.b64encode(open(os.path.join(d, n), 'rb').read()).decode()
h = hashlib.sha1(json.dumps(pack, sort_keys=True).encode()).hexdigest()[:10]
js = ('/* Згенеровано tools/build_tplpack.py — не редагувати вручну. Стандартні шаблони документів (base64). */\n'
      "'use strict';\nwindow.TPL_PACK_HASH = '%s';\nwindow.TPL_PACK = %s;\n" % (h, json.dumps(pack, indent=0)))
open(os.path.join(root, 'js', 'tpl-pack.js'), 'w').write(js)
print('templates:', len(pack), 'hash', h, 'bytes', len(js))
