#!/usr/bin/env python3
"""Run inside the built image: voice, recognition model, PDF and Word extraction."""
import base64
from io import BytesIO
from pathlib import Path
import tempfile
import zipfile
from shadowing import Library
from pypdf import PdfWriter
from pypdf.generic import DictionaryObject, NameObject, DecodedStreamObject
from vosk import Model, SetLogLevel

with tempfile.TemporaryDirectory() as directory:
    library=Library(Path(directory)/'library')
    assert all(library.available().values()), library.available()
    note=library.dispatch({'action':'note-save','title':'Comprobación','text':'Hoy tenemos un ratito para aprender.','source':''})
    audio=library.dispatch({'action':'audio','id':note['id'],'index':0,'speed':'natural'})
    assert audio.startswith('data:audio/wav;base64,')
    assert len(base64.b64decode(audio.split(',')[1]))>1000
    # Import a real minimal Word document through the shared dispatcher.
    word=BytesIO()
    with zipfile.ZipFile(word,'w') as output:
        output.writestr('word/document.xml','<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Un día en Madrid. Nos tomamos un café.</w:t></w:r></w:p></w:body></w:document>')
    doc=library.dispatch({'action':'import','name':'Ejemplo.docx','data':base64.b64encode(word.getvalue()).decode()})
    assert doc['segments']
    pdf=PdfWriter(); page=pdf.add_blank_page(width=595,height=842)
    font=DictionaryObject({NameObject('/Type'):NameObject('/Font'),NameObject('/Subtype'):NameObject('/Type1'),NameObject('/BaseFont'):NameObject('/Helvetica')})
    page[NameObject('/Resources')]=DictionaryObject({NameObject('/Font'):DictionaryObject({NameObject('/F1'):pdf._add_object(font)})})
    stream=DecodedStreamObject();stream.set_data(b'BT /F1 14 Tf 45 780 Td (Buenos dias. Hoy vamos al mercado.) Tj ET')
    page[NameObject('/Contents')]=pdf._add_object(stream)
    content=BytesIO();pdf.write(content)
    imported=library.dispatch({'action':'import','name':'Prueba.pdf','data':base64.b64encode(content.getvalue()).decode()})
    assert len(imported['segments'])==2
    SetLogLevel(-1)
    model=Model('models/vosk-model-small-es-0.42')
    assert model
    assert list(Path('web/audio').rglob('*.mp3'))
    assert Path('web/offline-assets.json').is_file()
    print('Voice, document import, recognition model and Safari assets: OK')
