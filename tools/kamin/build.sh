#!/bin/sh
# Пересобрать слои сцены (около 1,5 часа на 4 ядрах). l — широкий экран, p — телефон.
cd "$(dirname "$0")" && mkdir -p out
for k in l p; do python3 ext.py $k 1 40 out && python3 int.py $k .86 96 out; done
python3 pack.py out ../../site/kamin/img | tail -1 > ../../site/kamin/img/meta.json
