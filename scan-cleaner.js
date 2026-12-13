(() => {
 'use strict';
 const $ = id => document.getElementById(id), limit=20*1024*1024;
 const ids=['x','y','width','height','rotation','grayscale','brightness','contrast'];
 let image=null, upload=0, revision=0, output=null;
 let queue=[], queueRevision=0, busy=false, nextId=1;
 const maxPixels=16000000, totalPixels=32000000;
 function queueStatus(message){$('queue-status').textContent=message;}
 function renderQueue(){
  const list=$('queue-list'); list.replaceChildren();
  queue.forEach((item,index)=>{
   const li=document.createElement('li'), img=document.createElement('img');
   img.src=item.url; img.alt=`Pratinjau halaman ${index+1}`; img.style.cssText='max-width:100px;max-height:100px;vertical-align:middle'; li.append(img,document.createTextNode(` Halaman ${index+1} (${item.width} × ${item.height}) `));
   for(const [label,delta] of [['Naik',-1],['Turun',1],['Hapus',0]]){
    const button=document.createElement('button'); button.type='button';button.textContent=label;button.setAttribute('aria-label',`${label} halaman ${index+1}`);button.disabled=(delta===-1&&index===0)||(delta===1&&index===queue.length-1);
    button.addEventListener('click',()=>{queueRevision++;if(delta===0){URL.revokeObjectURL(item.url);queue.splice(index,1)}else{[queue[index],queue[index+delta]]=[queue[index+delta],queue[index]]}renderQueue();queueStatus(`${queue.length} halaman dalam antrean.`)});li.append(button,' ');
   }list.append(li);
  });$('queue-export').disabled=busy||queue.length===0;
 }
 function clearQueue(){queueRevision++;queue.forEach(item=>URL.revokeObjectURL(item.url));queue=[];renderQueue();queueStatus('Antrean kosong.');}
 function invalidate(){revision++; output=null; $('download').disabled=true; $('send-pdf').disabled=true; $('queue-add').disabled=true; $('pdf-frame')?.remove(); $('after').width=0; $('after').height=0;}
 function feedback(message){$('status').textContent=message;}
 $('reset-session').addEventListener('click',()=>{
  upload++; invalidate(); clearQueue(); if(image)image.close(); image=null; $('file').value='';
  $('before').width=0; $('before').height=0;
  for(const id of ids){if(id==='grayscale')$(id).checked=false;else $(id).value=$(id).tagName==='SELECT'?'0':$(id).defaultValue;}
  feedback('Sesi dihapus. Pilih gambar untuk mulai lagi.');
 });
 function number(id,min,max){const s=$(id).value; if(!s.trim()) throw Error('Isi semua angka pengaturan.'); const n=Number(s); if(!Number.isInteger(n)||n<min||n>max) throw Error('Periksa angka potong dan penyesuaian agar berada dalam batas.'); return n;}
 $('file').addEventListener('change',async()=>{
  const job=++upload; invalidate(); if(image) image.close(); image=null; $('before').width=0; $('before').height=0;
  try {
   const file=$('file').files[0]; if(!file || !['image/png','image/jpeg'].includes(file.type) || !Number.isSafeInteger(file.size) || file.size<1 || file.size>limit) throw Error('Pilih PNG/JPEG yang tidak kosong, maksimal 20 MiB.');
   feedback('Membaca gambar…'); const buffer=await file.arrayBuffer(); if(job!==upload)return;
   if(buffer.byteLength<1 || buffer.byteLength>limit)throw Error('Ukuran gambar tidak valid; pilih gambar maksimal 20 MiB.');
   const bytes=new Uint8Array(buffer), type=file.type==='image/png'?'png':'jpeg';
   const header=LamaranResources.imageHeader(bytes,type), orientation=type==='jpeg'?LamaranResources.jpegOrientation(bytes):1;
   const bitmap=await createImageBitmap(new Blob([buffer],{type:file.type}));
   if(job!==upload){bitmap.close();return;}
   const swapped=orientation>=5 && orientation<=8, w=swapped?header.height:header.width, h=swapped?header.width:header.height;
   if(bitmap.width!==w||bitmap.height!==h){bitmap.close();throw Error('Dimensi gambar tidak sesuai header.');}
   image=bitmap; const c=$('before');c.width=w;c.height=h;c.getContext('2d').drawImage(bitmap,0,0);
   $('x').value='0';$('y').value='0';$('width').value=w;$('height').value=h;
   feedback('Gambar siap. Ubah pengaturan lalu tekan Terapkan pratinjau.');
  } catch(e){if(job===upload) feedback('Gambar gagal dibaca. '+e.message+' Pilih ulang PNG/JPEG yang valid.');}
 });
 ids.forEach(id=>$(id).addEventListener('input',()=>{invalidate();feedback('Pengaturan berubah. Tekan Terapkan pratinjau untuk memperbarui hasil.');}));
 $('apply').addEventListener('click',async()=>{
  invalidate(); const job=revision, source=image; let canvas;
  try {
   if(!source)throw Error('Pilih gambar dahulu.');
   const x=number('x',0,source.width-1), y=number('y',0,source.height-1), w=number('width',1,source.width), h=number('height',1,source.height), b=number('brightness',0,200), c=number('contrast',0,200), r=number('rotation',0,270);
   if(x+w>source.width||y+h>source.height||![0,90,180,270].includes(r))throw Error('Area potong harus berada di dalam gambar.');
   canvas=document.createElement('canvas'); canvas.width=r%180?h:w;canvas.height=r%180?w:h;
   const ctx=canvas.getContext('2d');ctx.filter=`grayscale(${$('grayscale').checked?100:0}%) brightness(${b}%) contrast(${c}%)`;ctx.translate(canvas.width/2,canvas.height/2);ctx.rotate(r*Math.PI/180);ctx.drawImage(source,x,y,w,h,-w/2,-h/2,w,h);
   const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png')); if(job!==revision)return; if(!blob)throw Error('PNG gagal dibuat.');
   output=blob;const after=$('after');after.width=canvas.width;after.height=canvas.height;after.getContext('2d').drawImage(canvas,0,0);$('download').disabled=false;$('send-pdf').disabled=false;$('queue-add').disabled=false;feedback('Pratinjau siap. Unduh PNG atau ubah pengaturan dan terapkan lagi.');
  } catch(e){if(job===revision)feedback(e.message+' Periksa pengaturan dan coba lagi.');}
 finally {if(canvas){canvas.width=0;canvas.height=0;}}
 });
 $('queue-add').addEventListener('click',()=>{
  if(!output)return; const width=$('after').width,height=$('after').height,pixels=width*height;
  if(queue.length>=5){queueStatus('Maksimal 5 halaman. Hapus halaman sebelum menambah.');return;}
  if(pixels>maxPixels||queue.reduce((n,x)=>n+x.pixels,0)+pixels>totalPixels||queue.reduce((n,x)=>n+x.blob.size,0)+output.size>limit){queueStatus('Batas antrean terlampaui: 20 MiB total, 16 MP per halaman, 32 MP total.');return;}
  if(queue.some(x=>x.blob===output)){queueStatus('Hasil ini sudah ditambahkan. Pilih atau terapkan hasil lain.');return;}
  queue.push({id:nextId++,blob:output,width,height,pixels,url:URL.createObjectURL(output)});queueRevision++;renderQueue();queueStatus(`${queue.length} halaman dalam antrean.`);
 });
 $('queue-export').addEventListener('click',async()=>{
  if(busy||!queue.length)return;busy=true;renderQueue();const job=queueRevision, items=queue.slice();
  try{
   if(!globalThis.PDFLib?.PDFDocument)throw Error('Pustaka PDF gagal dimuat. Periksa koneksi lalu muat ulang halaman.');
   if(items.length>5||items.reduce((n,x)=>n+x.blob.size,0)>limit||items.some(x=>x.pixels>maxPixels)||items.reduce((n,x)=>n+x.pixels,0)>totalPixels)throw Error('Batas antrean terlampaui.');
   queueStatus('Membuat PDF…');const pdf=await PDFLib.PDFDocument.create();
   for(const item of items){const bytes=await item.blob.arrayBuffer();if(job!==queueRevision)return;const png=await pdf.embedPng(bytes);if(job!==queueRevision)return;const page=pdf.addPage([595.28,841.89]),scale=Math.min((595.28-40)/png.width,(841.89-40)/png.height);const w=png.width*scale,h=png.height*scale;page.drawImage(png,{x:(595.28-w)/2,y:(841.89-h)/2,width:w,height:h});}
   const bytes=await pdf.save();if(job!==queueRevision)return;const url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'})),a=document.createElement('a');a.href=url;a.download='scan-gabungan.pdf';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);queueStatus('PDF dibuat. Periksa hasil unduhan.');
  }catch(e){if(job===queueRevision)queueStatus('PDF gagal dibuat. '+e.message+' Coba lagi.');}
  finally{busy=false;renderQueue();}
 });
 $('send-pdf').addEventListener('click',()=>{
  if(!output)return; const blob=output; $('pdf-frame')?.remove();
  const frame=document.createElement('iframe');frame.id='pdf-frame';frame.title='Gambar ke PDF';frame.style.cssText='width:100%;height:720px;border:1px solid #aaa';frame.src='index.html';
  frame.onload=()=>{frame.onload=null;if(frame.isConnected&&output===blob)frame.contentWindow.receiveScanPdfOffer(blob);};
  $('status').after(frame);
 });
 $('download').addEventListener('click',()=>{if(!output)return;const url=URL.createObjectURL(output),a=document.createElement('a');a.href=url;a.download='scan-cleaner.png';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});
})();