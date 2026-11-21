"""Check native ELF alignment, including extensions in Chaquopy archives."""
import io
import struct
import sys
import zipfile


def libraries(archive, prefix=''):
    for name in archive.namelist():
        if name.endswith('.so'):
            yield prefix + name, archive.read(name)
        elif name.startswith('assets/chaquopy/') and name.endswith('.imy'):
            with zipfile.ZipFile(io.BytesIO(archive.read(name))) as nested:
                yield from libraries(nested, name + '!/')


def check(path):
    count = 0
    with zipfile.ZipFile(path) as apk:
        for name, data in libraries(apk):
            assert data[:6] == b'\x7fELF\x02\x01', name
            offset = struct.unpack_from('<Q', data, 32)[0]
            size, headers = struct.unpack_from('<HH', data, 54)
            for index in range(headers):
                header = offset + index * size
                if struct.unpack_from('<I', data, header)[0] == 1:
                    alignment = struct.unpack_from('<Q', data, header + 48)[0]
                    assert alignment >= 16384, (name, alignment)
            count += 1
    assert count, 'No native libraries in APK'
    print(f'{count} native libraries: 16 KB ELF alignment OK')


if __name__ == '__main__':
    check(sys.argv[1])
