"""Reject native libraries which cannot run with Android's 16 KB page size."""
import struct, sys, zipfile
with zipfile.ZipFile(sys.argv[1]) as apk:
    libraries=[name for name in apk.namelist() if name.startswith('lib/') and name.endswith('.so')]
    assert libraries, 'No native libraries in APK'
    for name in libraries:
        data=apk.read(name)
        assert data[:6]==b'\x7fELF\x02\x01',name
        offset=struct.unpack_from('<Q',data,32)[0]
        size,count=struct.unpack_from('<HH',data,54)
        for i in range(count):
            header=offset+i*size
            if struct.unpack_from('<I',data,header)[0]==1:
                alignment=struct.unpack_from('<Q',data,header+48)[0]
                assert alignment>=16384,(name,alignment)
    print(f'{len(libraries)} native libraries: 16 KB ELF alignment OK')
