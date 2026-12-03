'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const src=fs.readFileSync('app.js','utf8');
const section=src.slice(src.indexOf('// TOOL 4: FOTO / SCAN KE PDF'),src.indexOf('// TOOL 5: KALKULATOR'));
const context={console,alert:()=>{},document:{getElementById:()=>null},LamaranResources:require('../lamaran-resources.js')};vm.createContext(context);vm.runInContext(section,context);
test('rejects 21 files instead of retaining an unbounded list',()=>{
 const files=Array.from({length:21},()=>({type:'image/png',size:1}));
 context.handleImgToPdfUpload(files);
 assert.equal(vm.runInContext('imgToPdfFiles.length',context),0);
});
test('preflights byte limits and headers before decoding',async()=>{
 let decoded=0, message='';
 const button={disabled:false,innerHTML:'',textContent:''};
 context.document.getElementById=()=>button;
 context.alert=s=>{message=s};
 context.lucide={createIcons(){}};
 context.PDFLib={PDFDocument:{create:async()=>({embedPng:async()=>{decoded++}})}};
 context.file={type:'image/png',size:1,arrayBuffer:async()=>new Uint8Array([1]).buffer};
 vm.runInContext('imgToPdfFiles=[file]',context);
 await context.executeImgToPdf();
 assert.equal(decoded,0);
 assert.match(message,/header|rusak|tidak didukung/i);
});
test('declared and actual byte limits accept exact and reject one over at a header seam',async()=>{
 let message='';context.alert=s=>{message=s};
 const button={disabled:false,innerHTML:''};context.document.getElementById=()=>button;
 for(const [size,actual,expected] of [[20971520,1,/rusak/],[20971521,1,/20 MiB/],[1,20971520,/rusak/],[1,20971521,/20 MiB/]]){
  context.file={type:'image/png',size,arrayBuffer:async()=>new Uint8Array(actual).buffer};
  vm.runInContext('imgToPdfFiles=[file]',context);message='';await context.executeImgToPdf();assert.match(message,expected);
 }
});
test('obsolete read failure cannot alert over a newer list',async()=>{
 let release, message='';
 context.alert=s=>{message=s};
 context.file={type:'image/png',size:1,arrayBuffer:()=>new Promise((resolve,reject)=>{release=()=>reject(Error('old failure'))})};
 vm.runInContext('imgToPdfFiles=[file]',context);
 const pending=context.executeImgToPdf();
 context.document.getElementById=()=>null;
 context.handleImgToPdfUpload([]);
 context.document.getElementById=()=>({disabled:false,innerHTML:''});
 release(); await pending;
 assert.equal(message,'');
});
