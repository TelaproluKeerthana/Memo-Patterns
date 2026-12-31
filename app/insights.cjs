'use strict';

// Only accept the editor's plain text, PNG raster and vector drawing formats.
const languages=new Set(['plain','python','cpp','c','java','javascript','typescript','csharp','go','rust','kotlin','sql']);
const tools=new Set(['pen','eraser','line','arrow','rect','ellipse','label']);
function pngSize(png){
  if(typeof png!=='string'||png.length>36*1024*1024||!png.startsWith('iVBORw0KGgo')||
    png.length%4||!/^[A-Za-z0-9+/]+={0,2}$/.test(png))throw Error('Invalid PNG in key insight.');
  const bytes=Buffer.from(png,'base64');
  if(bytes.length<45||bytes.toString('ascii',12,16)!=='IHDR'||bytes.toString('ascii',bytes.length-8,bytes.length-4)!=='IEND')
    throw Error('Incomplete image in key insight.');
  const width=bytes.readUInt32BE(16),height=bytes.readUInt32BE(20);
  if(!width||!height||width>2560||height>2560)throw Error('Invalid image dimensions.');
  return {width,height};
}
function stroke(s,width,height){
  if(!s||!tools.has(s.tool)||typeof s.color!=='string'||!/^#[0-9a-f]{6}$/i.test(s.color)||
     !Number.isFinite(s.size)||s.size<1||s.size>120||!Array.isArray(s.points)||
     !s.points.length||s.points.length%2||s.points.length>100000||
     s.points.some((n,i)=>!Number.isFinite(n)||n<0||n>(i%2?height:width)))
    throw Error('Invalid drawing stroke.');
  const out={tool:s.tool,color:s.color,size:s.size,points:s.points};
  if(s.tool==='label'){
    if(typeof s.text!=='string'||!s.text.trim()||s.text.length>120)throw Error('Invalid drawing label.');
    out.text=s.text;
  }
  return out;
}
function validateBlock(b){
  if(b?.type==='code'||b?.type==='text'){
    if(typeof b.text!=='string'||!b.text.trim()||b.text.length>32000||/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(b.text))
      throw Error('Enter text in each block or remove the empty block.');
    if(b.type==='text')return {type:'text',text:b.text};
    if(!languages.has(b.language))throw Error('Choose a code language.');
    return {type:'code',language:b.language,text:b.text};
  }
  if(b?.type!=='sketch'&&b?.type!=='image')throw Error('Unknown key insight block.');
  const {width,height}=pngSize(b.png);
  const block={type:b.type,png:b.png};
  if(b.type==='sketch'){
    if(!Array.isArray(b.strokes)||!b.strokes.length)throw Error('Draw something before saving the sketch.');
    block.strokes=b.strokes.map(s=>stroke(s,width,height));
    if(b.background){
      const original=pngSize(b.background);
      if(original.width!==width||original.height!==height)throw Error('Mismatched drawing background.');
      block.background=b.background;
    }
  }
  return block;
}
function validateBlocks(blocks){
  if(!Array.isArray(blocks))throw Error('Invalid key insight blocks.');
  return blocks.map(validateBlock);
}
module.exports={validateBlock,validateBlocks,pngSize};
