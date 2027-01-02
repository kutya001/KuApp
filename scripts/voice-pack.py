#!/usr/bin/env python3
"""Готовит файлы голоса для shared/voice из выпуска Supertonic 3 (int8). Нужен только при смене голоса.

    python3 scripts/voice-pack.py <папка sherpa-onnx-supertonic-3-tts-int8-…> <ort-wasm-simd-threaded.asyncify.wasm>

Что делает: перестраивает две сети так, чтобы их считал и видеочип (веса в файле остаются int8, расчёт — обычными числами),
режет всё на части до 20 МБ, сжимает gzip и записывает список частей в manifest.json. Нужен пакет onnx.
Источник: github.com/k2-fsa/sherpa-onnx, выпуск tts-models; onnxruntime-web 1.31.1 из npm."""
import gzip, hashlib, json, sys
from pathlib import Path
import onnx
from onnx import helper

SRC, WASM, OUT, PART = Path(sys.argv[1]), Path(sys.argv[2]), Path(__file__).resolve().parent.parent / 'shared/voice', 20 << 20


def clean(g, nodes):
    """Оставить только узлы и веса, которые кому-то нужны."""
    while True:
        used = {x for n in nodes for x in n.input} | {o.name for o in g.output}
        keep = [n for n in nodes if any(o in used for o in n.output)]
        if len(keep) == len(nodes): break
        nodes = keep
    ini = [i for i in g.initializer if i.name in used]
    del g.node[:]; g.node.extend(nodes); del g.initializer[:]; g.initializer.extend(ini)


def vocoder(m):
    """Убрать сжатие промежуточных чисел: пары Quantize → Dequantize."""
    g = m.graph; made = {o: n for n in g.node for o in n.output}; to = {}
    for n in g.node:
        q = made.get(n.input[0]) if n.op_type == 'DequantizeLinear' else None
        if q is not None and q.op_type == 'QuantizeLinear': to[n.output[0]] = q.input[0]
    nodes = [n for n in g.node if not (n.op_type == 'DequantizeLinear' and n.output[0] in to)]
    for n in nodes:
        for i, x in enumerate(n.input):
            while x in to: x = to[x]
            n.input[i] = x
    clean(g, nodes)


def estimator(m):
    """MatMulInteger с обвязкой → Dequantize веса и обычное умножение."""
    g = m.graph; made = {o: n for n in g.node for o in n.output}; by = {}
    for n in g.node:
        for x in n.input: by.setdefault(x, []).append(n)
    new, gone = {}, set()
    for n in g.node:
        if n.op_type != 'MatMulInteger': continue
        dq, cast = made[n.input[0]], by[n.output[0]][0]; mul = by[cast.output[0]][0]
        scale = made[next(x for x in mul.input if x != cast.output[0])]
        assert (dq.op_type, cast.op_type, mul.op_type, scale.op_type) == ('DynamicQuantizeLinear', 'Cast', 'Mul', 'Mul')
        w, f = next(x for x in scale.input if x != dq.output[1]), n.output[0] + '_w'
        new[mul.output[0]] = [helper.make_node('DequantizeLinear', [n.input[1], w, *n.input[3:4]], [f]), helper.make_node('MatMul', [dq.input[0], f], [mul.output[0]])]
        gone |= {n.output[0], cast.output[0], scale.output[0]}
    clean(g, [y for n in g.node if n.output[0] not in gone for y in new.get(n.output[0], [n])])


def model(name, change):
    m = onnx.load(SRC / f'{name}.int8.onnx'); change(m); onnx.checker.check_model(m); return m.SerializeToString()


files = {
    'wasm': WASM.read_bytes(), 'dur': (SRC / 'duration_predictor.int8.onnx').read_bytes(), 'text': (SRC / 'text_encoder.int8.onnx').read_bytes(),
    'vec': model('vector_estimator', estimator), 'voc': model('vocoder', vocoder), 'abc': (SRC / 'unicode_indexer.bin').read_bytes(), 'styles': (SRC / 'voice.bin').read_bytes(),
}
for old in OUT.glob('*.bin'): old.unlink()
OUT.mkdir(exist_ok=True); man, total = {}, 0
for key, b in files.items():
    parts = []
    for i in range(0, len(b), PART):
        z = gzip.compress(b[i:i + PART], 9, mtime=0); name = f'{key}-{i // PART}-{hashlib.sha256(z).hexdigest()[:8]}.bin'
        (OUT / name).write_bytes(z); parts.append([name, len(z)]); total += len(z)
    man[key] = {'size': len(b), 'parts': parts}
(OUT / 'manifest.json').write_text(json.dumps({'id': 'supertonic-3', 'bytes': total, 'files': man}, indent=1) + '\n')
print(f'{sum(len(f["parts"]) for f in man.values())} частей, {total / 1e6:.1f} МБ')
