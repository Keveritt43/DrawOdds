import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import ts from 'typescript';

test('paragraphs cannot wrap disclosure controls that cause browsers to split the server markup',()=>{
 const violations:string[]=[];
 for(const path of readdirSync('src',{recursive:true,encoding:'utf8'})){
  if(!path.endsWith('.tsx'))continue;
  const source=readFileSync(join('src',path),'utf8');
  if(!/<(Term|details)\b/.test(source))continue;
  const file=ts.createSourceFile(path,source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
  function visit(n:ts.Node){
   if(ts.isJsxOpeningElement(n)&&['Term','details'].includes(n.tagName.getText(file))){
    for(let parent:ts.Node|undefined=n.parent;parent;parent=parent.parent){
     if(ts.isJsxElement(parent)&&parent.openingElement.tagName.getText(file)==='p'){
      violations.push(path+' line '+(file.getLineAndCharacterOfPosition(n.getStart(file)).line+1));
      break;
     }
    }
   }
   ts.forEachChild(n,visit);
  }
  visit(file);
 }
 assert.deepEqual(violations,[]);
});
