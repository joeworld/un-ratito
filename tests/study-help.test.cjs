const {test}=require('node:test');
const assert=require('node:assert/strict');
const {formatAnswer}=require('../web/study-help.js');

test('Une fragmentos de una respuesta y mantiene las citas junto a la frase',()=>{
  const html=formatAnswer({parts:[{text:'Compartir un café',sources:[1,1]},{text:'. Es una forma de quedar.\n\nOtro párrafo.',sources:[]}],sources:[{title:'café | RAE',url:'https://dle.rae.es/café'}]});
  assert.match(html,/Compartir un café\.<sup/);
  assert.match(html,/<\/sup> Es una forma de quedar\.<\/p><p>Otro párrafo\./);
  assert.equal((html.match(/data-study-citation=/g)||[]).length,1);
  assert.match(html,/<details class="study-sources">/);
});

test('Organiza subtítulos, listas y ejemplos tanto en texto plano como en Markdown',()=>{
  const html=formatAnswer({parts:[{text:'Una explicación breve.\n\nCómo funciona:\n\n- Primera idea\nque sigue en otra línea.\n- Segunda idea.\n\n## Un ejemplo\n> Cuanto más practico, mejor me sale.\n\n**Matices útiles**\n1. **Cuanto** no lleva tilde.\n2. Es una comparación.',sources:[]}],sources:[]});
  assert.match(html,/<h4>Cómo funciona<\/h4><ul><li>Primera idea que sigue en otra línea\.<\/li><li>Segunda idea\.<\/li><\/ul>/);
  assert.match(html,/<h4>Un ejemplo<\/h4><blockquote>Cuanto más practico, mejor me sale\.<\/blockquote>/);
  assert.match(html,/<h4>Matices útiles<\/h4><ol><li><strong>Cuanto<\/strong> no lleva tilde\./);
  assert.doesNotMatch(html,/<br>|white-space|study-sources/);
});

test('El texto y las fuentes no pueden introducir HTML ni enlaces ejecutables',()=>{
  const html=formatAnswer({parts:[{text:'<img src=x onerror=alert(1)> **<script>**\uE0003\uE001',sources:[1,2,3,99,'3']}],sources:[
    {url:'javascript:alert(1)',title:'No válido'},
    {url:'https://private:password@example.org',title:'Tampoco'},
    {url:'https://example.org/"',title:'<img onerror=alert(1)>'}
  ]});
  assert.doesNotMatch(html,/<img|<script|href="javascript:|private:password/);
  assert.match(html,/&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.equal((html.match(/data-study-citation=/g)||[]).length,1);
  assert.match(html,/id="study-source-3"/);
});

test('El énfasis no deja asteriscos y una fórmula en negrita sigue siendo texto',()=>{
  const html=formatAnswer({parts:[{text:'**Cuanto + más/menos + …, más/menos + …**\n\nSe escribe *cuanto* sin tilde.',sources:[]}],sources:[]});
  assert.match(html,/<p><strong>Cuanto \+ más/);
  assert.match(html,/<em>cuanto<\/em>/);
  assert.doesNotMatch(html,/\*|<h4>/);
});
