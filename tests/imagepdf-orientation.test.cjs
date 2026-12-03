'use strict';
const {test}=require('node:test'), assert=require('node:assert/strict');
const {jpegOrientation}=require('../lamaran-resources.js');
function exif(n,le=false){const b=Buffer.from([255,216,255,225,0,34,69,120,105,102,0,0,77,77,0,42,0,0,0,8,0,1,1,18,0,3,0,0,0,1,0,n,0,0,0,0,0,0,255,217]);if(le){b.write('II',12);b.writeUInt16LE(42,14);b.writeUInt32LE(8,16);b.writeUInt16LE(1,20);b.writeUInt16LE(274,22);b.writeUInt16LE(3,24);b.writeUInt32LE(1,26);b.writeUInt16LE(n,30)}return b}
test('EXIF orientation parses both byte orders and rejects malformed or duplicate metadata',()=>{for(const le of [false,true])for(let n=1;n<=8;n++)assert.equal(jpegOrientation(exif(n,le)),n);assert.equal(jpegOrientation(Buffer.from([255,216,255,217])),1);assert.throws(()=>jpegOrientation(exif(9)));let bad=exif(6);bad[12]=0;assert.throws(()=>jpegOrientation(bad));let a=exif(6),b=exif(3);assert.throws(()=>jpegOrientation(Buffer.concat([a.subarray(0,-2),b.subarray(2)])));});
