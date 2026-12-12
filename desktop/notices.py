"""Collect Rust notices for a release using locally cached, locked crates only.

python desktop/notices.py --target x86_64-pc-windows-msvc --output THIRD-PARTY-NOTICES.txt
Repeat --target for a multi-architecture bundle. Run after cargo build.
"""
import argparse
import hashlib
import io
import json
import os
from pathlib import Path, PurePosixPath
import re
import subprocess
import tarfile

ROOT = Path(__file__).resolve().parents[1]
CARGO = ROOT / 'src-tauri'
REGISTRY = 'registry+https://github.com/rust-lang/crates.io-index'
TARGETS = ('x86_64-pc-windows-msvc', 'aarch64-apple-darwin', 'x86_64-apple-darwin')
NOTICE = re.compile(
    r'(?:LICEN[CS]E|COPYRIGHT|NOTICE|COPYING|UNLICENSE|PATENTS|THIRD[-_]PARTY[-_]NOTICES?)'
    r'(?:[-_.](?:[A-Z0-9_-]+(?:\.\d+)*)(?:\.(?:txt|md))?)?', re.I)
# Additional notices shipped inside the locked archives, outside the package root.
EXTRA = {
    'regex-syntax': {'src/unicode_tables/LICENSE-UNICODE'},
    'tracing-core': {'src/spin/LICENSE'},
    'rfd': {'src/backend/xdg_desktop_portal/window_identifier/LICENSE'},
}


def checksums():
    # Cargo's generated v4 lockfile uses single-line literals for these fields.
    # Read only these four fields so macOS system Python does not need tomllib.
    result = {}
    for block in (CARGO / 'Cargo.lock').read_text(encoding='utf8').split('[[package]]\n')[1:]:
        values = dict(re.findall(r'^(name|version|source|checksum) = "([^"\n]+)"$', block, re.M))
        if values.get('source') == REGISTRY:
            result[values['name'], values['version']] = values['checksum']
    return result


def dependencies(target):
    metadata = json.loads(subprocess.check_output([
        'cargo', 'metadata', '--format-version', '1', '--locked', '--offline',
        '--manifest-path', str(CARGO / 'Cargo.toml'), '--filter-platform', target,
    ], cwd=ROOT))
    packages = {p['id']: p for p in metadata['packages']}
    nodes = {n['id']: n for n in metadata['resolve']['nodes']}
    root = metadata['resolve']['root']
    pending, seen = [root], set()
    while pending:
        key = pending.pop()
        if key in seen:
            continue
        seen.add(key)
        if key != root:
            pkg = packages[key]
            if pkg['source'] != REGISTRY:
                raise ValueError('Review non-registry dependency ' + pkg['name'])
            yield pkg
        for dep in nodes[key]['deps']:
            if any(kind['kind'] != 'dev' for kind in dep['dep_kinds']):
                pending.append(dep['pkg'])


def notices(pkg, locked):
    name, version = pkg['name'], pkg['version']
    slug = f'{name}-{version}'
    source = Path(pkg['manifest_path']).parent
    home = Path(os.environ.get('CARGO_HOME') or Path.home() / '.cargo').resolve()
    registry = home / 'registry'
    if (source.name != slug or source.parent.parent.resolve() != registry / 'src'
            or not re.fullmatch(r'[A-Za-z0-9_.+-]+', slug)):
        raise ValueError(f'Unexpected Cargo source for {slug}')
    cache = registry / 'cache' / source.parent.name
    archive = cache / (slug + '.crate')
    if archive.resolve() != archive:
        raise ValueError(f'Unexpected Cargo cache link for {slug}')
    payload = archive.read_bytes()
    if hashlib.sha256(payload).hexdigest() != locked[name, version]:
        raise ValueError(f'Cargo.lock checksum mismatch for {slug}')

    # Never extract archives or follow source paths, symlinks or license_file
    # references into the filesystem. Only allow named, bounded text members.
    result = {}
    with tarfile.open(fileobj=io.BytesIO(payload), mode='r:gz') as crate:
        for member in crate:
            path = PurePosixPath(member.name)
            if not member.isfile() or not path.parts or path.parts[0] != slug:
                continue
            rel = path.relative_to(slug).as_posix()
            if not NOTICE.fullmatch(rel) and rel not in EXTRA.get(name, ()):
                continue
            if member.size > 1024 * 1024:
                raise ValueError(f'Oversized notice in {slug}')
            text = crate.extractfile(member).read().decode('utf-8-sig').replace('\r\n', '\n').strip()
            if not text or '\x00' in text:
                raise ValueError(f'Invalid license file in {slug}')
            result[rel] = text
    return result


def supplement(pkg, by_name):
    # Some monorepos omit workspace-level notices from individual .crate files.
    # Never assign a different project's copyright to a package.
    name = pkg['name']
    if name in ('tauri-plugin', 'alloc-stdlib'):
        sibling = 'tauri' if name == 'tauri-plugin' else 'alloc-no-stdlib'
        other, texts = by_name[sibling]
        if pkg['repository'] == other['repository'] and pkg['license'] == other['license']:
            return {f'{sibling}/{file} (shared project)': text for file, text in texts.items()}
    if name == 'selectors' and pkg['license'] == 'MPL-2.0':
        return {'MPL-2.0 text from cssparser': by_name['cssparser'][1]['LICENSE']}
    if 'MIT' in pkg['license'].split() and pkg['repository'] in (
            'https://github.com/wravery/webview2-rs', 'https://github.com/madsmtm/objc2'):
        # Include the standard MIT permission and warranty text, with an explicit
        # upstream reference in lieu of guessing a missing copyright notice.
        mit = by_name['tauri'][1]['LICENSE-MIT']
        return {'MIT text (no notice in archive), see ' + pkg['repository']:
                mit[mit.index('Permission is hereby granted'):]}
    raise ValueError(f"No reviewed license source for {name} {pkg['version']}")


def generate(targets):
    packages = {p['id']: p for t in targets for p in dependencies(t)}
    ordered = sorted(packages.values(), key=lambda p: (p['name'], p['version']))
    if not ordered:
        raise ValueError('No Rust dependencies found')
    locked = checksums()
    texts = {p['id']: notices(p, locked) for p in ordered}
    by_name = {p['name']: (p, texts[p['id']]) for p in ordered}
    sections = [
        '墨页 Moye  |  Third-party Rust notices',
        'Targets  ' + ', '.join(targets),
        f'{len(ordered)} Cargo packages including build dependencies',
        'Each package links to its published source. Identical notices are printed once.',
        'Shared or standard license texts are identified when the crate omits a license file.',
        'Frontend notices are available separately in the editor under “开源许可”.',
    ]
    ids = {}
    for p in ordered:
        name, version = p['name'], p['version']
        entries = texts[p['id']] or supplement(p, by_name)
        sections.extend(['', f"{name} {version}  |  {p['license']}",
                         f'https://crates.io/crates/{name}/{version}'])
        for filename, text in sorted(entries.items()):
            label = ids.setdefault(text, f'[{len(ids) + 1:03d}]')
            sections.append(f'  {label}  {filename}')
    for text, label in ids.items():
        sections.extend(['', '=' * 72, label, '', text])
    return '\n'.join(sections) + '\n'


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--target', action='append', required=True, choices=TARGETS)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    data = generate(sorted(set(args.target))).encode('utf8')
    args.output.write_bytes(data)
    print(f'Generated {args.output.name} ({len(data)} bytes)')
