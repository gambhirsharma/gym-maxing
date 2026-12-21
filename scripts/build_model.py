"""Build public/model/body.glb from BodyParts3D STL files.

Usage: python build_model.py <cache_dir> <out.glb>
  cache_dir contains stl/*.stl, parts_list_e.txt and sel.json ({"muscle": [ids], "bone": [ids]}).
Needs: numpy trimesh fast-simplification

Source data: BodyParts3D, (c) The Database Center for Life Science, CC BY-SA 2.1 Japan.
"""
import json, re, sys
from multiprocessing import Pool
from pathlib import Path

import fast_simplification
import numpy as np
import trimesh

CACHE, OUT = Path(sys.argv[1]), Path(sys.argv[2])

# (region, regex on muscle name). First match wins.
RULES = [
    ('skip', r'diaphragm|transversus|coccyg|sphincter|pubo|levator ani|pterygoid|intercostal|levatores costarum|intertransvers|interspinales|rotator$|subclavius|serratus posterior'),
    ('tendon', r'iliotibial tract|linea alba|inguinal ligament|retinaculum|calcaneal tendon|aponeurosis|intermediate tendon'),
    ('chestUpper', r'clavicular part of .*pectoralis major'),
    ('chestLower', r'(sternocostal|abdominal) part of .*pectoralis major'),
    ('frontDelt', r'clavicular part of .*deltoid'),
    ('sideDelt', r'acromial part of .*deltoid'),
    ('rearDelt', r'spinal part of .*deltoid'),
    ('biceps', r'biceps brachii|brachialis|coracobrachialis'),
    ('triceps', r'triceps brachii|anconeus'),
    ('forearms', r'brachioradialis|(extensor|flexor) carpi|extensor digitorum$|extensor digiti minimi|extensor indicis|extensor pollicis|abductor pollicis longus|flexor digitorum (superficialis|profundus)|flexor pollicis longus|palmaris longus|pronator|supinator'),
    ('traps', r'trapezius'),
    ('rhomboids', r'rhomboid'),
    ('lats', r'latissimus dorsi|teres major'),
    ('rotatorCuff', r'infraspinatus|supraspinatus|teres minor|subscapularis'),
    ('lowerBack', r'iliocostalis (lumborum|thoracis)|longissimus thoracis|spinalis thoracis|multifidus|quadratus lumborum'),
    ('abs', r'rectus abdominis|pyramidalis'),
    ('obliques', r'(external|internal) oblique'),
    ('serratus', r'serratus anterior'),
    ('hipFlexors', r'iliacus|psoas|tensor fasciae latae|sartorius'),
    ('glutes', r'gluteus'),
    ('quads', r'rectus femoris|vastus'),
    ('hamstrings', r'biceps femoris|semimembranosus|semitendinosus'),
    ('adductors', r'adductor (brevis|longus|magnus|minimus)|gracilis|pectineus'),
    ('calves', r'gastrocnemius|soleus|plantaris'),
    ('shins', r'tibialis anterior|extensor digitorum longus|extensor hallucis longus|fibularis'),
    ('neck', r'sternocleidomastoid|splenius|scalenus|levator scapulae'),
]
DENSITY = {'other': 45_000, 'tendon': 60_000, 'bone': 70_000}  # triangles per m^2 of surface
DENSITY_DEFAULT = 130_000


def classify(name):
    for region, rx in RULES:
        if re.search(rx, name):
            return region
    return 'other'


def process(job):
    fid, region = job
    m = trimesh.load(CACHE / 'stl' / f'{fid}.stl', process=True)
    v, f = np.asarray(m.vertices, np.float32), np.asarray(m.faces)
    area_m2 = m.area / 1e6
    target = max(120, int(area_m2 * DENSITY.get(region, DENSITY_DEFAULT)))
    if len(f) > target:
        v, f = fast_simplification.simplify(v, f, target_count=target)
    # BodyParts3D: mm, z up, front = -y  ->  three.js: m, y up, front = +z
    v = np.stack([v[:, 0], v[:, 2], -v[:, 1]], axis=1) / 1000.0
    return region, v, f


def main():
    names = dict(l.rstrip('\n').split('\t') for l in open(CACHE / 'parts_list_e.txt') if '\t' in l)
    sel = json.load(open(CACHE / 'sel.json'))
    jobs = [(i, 'bone') for i in sel['bone']]
    jobs += [(i, classify(names[i])) for i in sel['muscle'] if i not in set(sel['bone'])]
    jobs = [j for j in jobs if j[1] != 'skip']

    groups = {}
    with Pool() as pool:
        for region, v, f in pool.imap_unordered(process, jobs, chunksize=4):
            groups.setdefault(region, []).append(trimesh.Trimesh(v, f, process=False))

    merged = {r: trimesh.util.concatenate(ms) for r, ms in groups.items()}
    # Flat tendon sheets hide the muscles underneath; cut windows so those stay visible.
    def cut(region, under, pad_x, y_max=None):
        m, (lo, hi) = merged[region], merged[under].bounds
        c = m.triangles_center
        hide = (c[:, 0] > lo[0] + pad_x) & (c[:, 0] < hi[0] - pad_x) & (c[:, 1] > lo[1]) & (c[:, 1] < (y_max or hi[1]))
        m.update_faces(~hide)
        m.remove_unreferenced_vertices()

    cut('obliques', 'abs', 0.004)  # rectus sheath over the abs
    lb = merged['lowerBack'].bounds
    cut('lats', 'lowerBack', 0.5 * (lb[1][0] - lb[0][0]) - 0.058, y_max=lb[0][1] + 0.36 * (lb[1][1] - lb[0][1]))  # lumbar fascia

    bone = merged['bone'].bounds
    shift = np.array([(bone[0][0] + bone[1][0]) / 2, min(m.bounds[0][1] for m in merged.values()), (bone[0][2] + bone[1][2]) / 2])

    scene = trimesh.Scene()
    for region, m in sorted(merged.items()):
        m.apply_translation(-shift)
        m.visual = trimesh.visual.ColorVisuals(m)  # no materials; colored in the app
        _ = m.vertex_normals
        scene.add_geometry(m, node_name=region, geom_name=region)
        print(f'{region:12s} {len(groups[region]):4d} parts {len(m.faces):7d} tris')
    allb = scene.bounds
    print('bounds', allb.round(3).tolist(), 'total tris', sum(len(m.faces) for m in merged.values()))
    OUT.parent.mkdir(parents=True, exist_ok=True)
    scene.export(OUT)


if __name__ == '__main__':
    main()
