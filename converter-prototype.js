'use strict';
function dimensions(b){const v=new DataView(b.buffer,b.byteOffset,b.byteLength);if(b.length>=24&&[137,80,78,71,13,10,26,10].every((x,i)=>b[i]===x)&&String.fromCharCode(...b.slice(12,16))==='IHDR')return [v.getUint32(16),v.getUint32(20)];if(b.length>=4&&b[0]===255&&b[1]===216){let i=2;while(i+4<=b.length){if(b[i++]!==255)throw Error('JPEG rusak');while(b[i]===255)i++;const m=b[i++];if(m===217||m===218)break;if(m===1||(m>=208&&m<=215))continue;if(i+2>b.length)break;const len=v.getUint16(i);if(len<2||i+len>b.length)break;if([192,193,194,195,197,198,199,201,202,203,205,206,207].includes(m)){if(len<7)break;return [v.getUint16(i+5),v.getUint16(i+3)]}i+=len}}throw Error('PNG/JPEG rusak atau tidak didukung')}
// Browser image decoding applies JPEG EXIF orientation; only 5–8 swap the
// header dimensions. Read bounded TIFF metadata before retaining decode checks.
function jpegOrientation(bytes){
 if(bytes.length<4||bytes[0]!==255||bytes[1]!==216)return 1;
 const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);let i=2;
 while(i+4<=bytes.length){
  if(bytes[i++]!==255)return 1;while(bytes[i]===255)i++;
  const marker=bytes[i++];if(marker===217||marker===218)return 1;
  if(marker===1||(marker>=208&&marker<=215))continue;
  if(i+2>bytes.length)return 1;const length=v.getUint16(i),end=i+length,start=i+2;
  if(length<2||end>bytes.length)return 1;
  if(marker===225&&length>=16&&[69,120,105,102,0,0].every((x,n)=>bytes[start+n]===x)){
   const t=start+6,le=bytes[t]===73&&bytes[t+1]===73,be=bytes[t]===77&&bytes[t+1]===77;
   if((!le&&!be)||v.getUint16(t+2,le)!==42)return 1;
   const ifd=t+v.getUint32(t+4,le);if(ifd<t+8||ifd+2>end)return 1;
   const count=v.getUint16(ifd,le);if(ifd+2+count*12>end)return 1;
   for(let n=0;n<count;n++){
    const e=ifd+2+n*12;
    if(v.getUint16(e,le)===274&&v.getUint16(e+2,le)===3&&v.getUint32(e+4,le)===1){
     const value=v.getUint16(e+8,le);return value>=1&&value<=8?value:1;
    }
   }
  }
  i=end;
 }
 return 1;
}

const fileInput = document.querySelector('#file');
const format = document.querySelector('#format');
const button = document.querySelector('#convert');
const status = document.querySelector('#status');
const dropzone = document.querySelector('#dropzone');
const preview = document.querySelector('#preview');
const selectedView = document.querySelector('#selected');
let generation = 0, selected = null, previewUrl = null, converting = false;
function clearPreview() {
 if (previewUrl) URL.revokeObjectURL(previewUrl);
 previewUrl = null; preview.removeAttribute('src'); selectedView.hidden = true;
 document.querySelector('#filename').textContent = ''; document.querySelector('#filedetails').textContent = '';
}
async function chooseFile(file) {
 const job = ++generation; selected = null; converting = false; format.disabled = false; button.disabled = true; clearPreview(); status.classList.remove('error');
 if (!file) { status.textContent = 'Belum ada gambar dipilih.'; return; }
 status.textContent = 'Memeriksa gambar…';
 try {
  if (!file.size || file.size > 10 * 1024 * 1024) throw Error('Berkas kosong atau melebihi 10 MiB.');
  const bytes = new Uint8Array(await file.arrayBuffer()); if (job !== generation) return;
  if (!bytes.length || bytes.length > 10 * 1024 * 1024) throw Error('Ukuran data tidak valid.');
  let [width, height] = dimensions(bytes);
  if (!width || !height || !Number.isSafeInteger(width * height) || width * height > 16000000) throw Error('Ukuran gambar melebihi 16 juta piksel.');
  if (jpegOrientation(bytes) >= 5) [width, height] = [height, width];
  const bitmap = await createImageBitmap(new Blob([bytes]));
  try { if (job !== generation) return; if (bitmap.width !== width || bitmap.height !== height) throw Error('Dimensi gambar tidak cocok.'); }
  finally { bitmap.close(); }
  selected = {bytes, width, height}; button.disabled = false;
  previewUrl = URL.createObjectURL(new Blob([bytes])); preview.src = previewUrl;
  document.querySelector('#filename').textContent = file.name;
  document.querySelector('#filedetails').textContent = `${(file.size / 1024).toFixed(1)} KiB · ${width} × ${height} piksel`;
  selectedView.hidden = false;
  status.textContent = 'Gambar siap dikonversi.';
 } catch (error) { if (job === generation) { status.classList.add('error'); status.textContent = `Tidak dapat membaca gambar: ${error.message}. Pilih PNG/JPEG lain.`; } }
}
fileInput.addEventListener('change', () => chooseFile(fileInput.files[0]));
for (const event of ['dragenter', 'dragover']) dropzone.addEventListener(event, e => { e.preventDefault(); dropzone.classList.add('dragging'); });
for (const event of ['dragleave', 'drop']) dropzone.addEventListener(event, e => { e.preventDefault(); dropzone.classList.remove('dragging'); });
dropzone.addEventListener('drop', e => { fileInput.value = ''; chooseFile(e.dataTransfer.files[0]); });
format.addEventListener('change', () => { if (selected && !converting) { generation++; button.disabled = false; status.textContent = 'Format diubah. Siap dikonversi.'; } });
button.addEventListener('click', async () => {
 if (!selected) return;
 const job = ++generation, source = selected, type = format.value; converting = true; format.disabled = true; button.disabled = true; status.textContent = 'Mengonversi…';
 let bitmap, canvas;
 try {
  bitmap = await createImageBitmap(new Blob([source.bytes])); if (job !== generation) return;
  canvas = document.createElement('canvas'); canvas.width = source.width; canvas.height = source.height;
  const context = canvas.getContext('2d'); if (!context) throw Error('Canvas tidak tersedia');
  if (type === 'image/jpeg') { context.fillStyle = '#fff'; context.fillRect(0, 0, canvas.width, canvas.height); }
  context.drawImage(bitmap, 0, 0);
  const blob = await new Promise(resolve => canvas.toBlob(resolve, type, 0.9)); if (job !== generation) return;
  if (!blob || blob.type !== type) throw Error('Encoder tidak tersedia');
  const url = URL.createObjectURL(blob), a = document.createElement('a'); a.href = url; a.download = type === 'image/png' ? 'alatkilat.png' : 'alatkilat.jpg'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 60000);
  status.textContent = 'Unduhan siap. Pilih gambar lain untuk mengulang.';
 } catch (error) { if (job === generation) status.textContent = `Konversi gagal: ${error.message}. Coba lagi atau pilih gambar lain.`; }
 finally { if (bitmap) bitmap.close(); if (canvas) { canvas.width = 0; canvas.height = 0; } if (job === generation) { converting = false; format.disabled = false; button.disabled = !selected; } }
});
