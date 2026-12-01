import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectPdf, renderPrintPage} from '../src/pdf.mjs';
import {samplePDF} from '../src/demo.mjs';
test('the real PDF selection path reads page count and hash even when iPhone supplies no MIME type',async()=>{
 const file=new Blob([samplePDF(3)]);file.name='Three pages.pdf';const metadata=await inspectPdf(file);
 assert.equal(metadata.pages,3);assert.equal(metadata.name,file.name);assert.match(metadata.sha256,/^[a-f0-9]{64}$/);assert.equal(metadata.bytes,file.size);
});
test('print layout leaves the paper clip active and starts the PDF with an empty canvas path', async () => {
 const path = [];
 let clipped = false;
 const context = {
  fillRect() {}, save() {}, restore() {},
  beginPath() { path.length = 0; },
  rect(...bounds) { path.push(bounds); },
  clip() { assert.equal(path.length, 1); clipped = true; },
 };
 const page = {
  getViewport: ({scale}) => ({width:595 * scale, height:842 * scale}),
  render({canvasContext}) {
   // A PDF can immediately start an even-odd clip without clearing the path.
   assert.equal(canvasContext, context);
   assert.equal(clipped, true);
   assert.deepEqual(path, []);
   return {promise:Promise.resolve()};
  }
 };
 const pdf = {getPage:async () => page};
 const canvas = {getContext:() => context};
 await renderPrintPage(pdf, 1, canvas, {paper:'A4', actualSize:false}, {showMargins:false});
});
test('handouts arrange selected slides in order and produce stable PDF bytes', async () => {
 const {prepareHandout} = await import('../src/handout-pdf.mjs');
 const {openPdf} = await import('../src/pdf.mjs');
 const file = new File([samplePDF(12)], 'Slides.pdf', {type:'application/pdf'});
 const pdf = await inspectPdf(file);
 const item = {file, pdf, options: {
  paper:'A4', pages:12, copies:2, color:false, duplex:true, slidesPerSide:4,
  pageRanges:[{start:1,end:3},{start:5,end:10},{start:12,end:12}],
 }};
 const prepared = await prepareHandout(item);
 assert.equal(prepared.pdf.pages, 3);
 assert.deepEqual(prepared.options, {paper:'A4', pages:3, copies:2, color:false, duplex:true, pageRanges:[], actualSize:false});
 assert.equal(prepared.pdf.name, 'Slides (4 slides per side).pdf');
 assert.equal((await prepareHandout(item)).pdf.sha256, prepared.pdf.sha256);
 const output = await openPdf(new Uint8Array(await prepared.file.arrayBuffer()));
 try {
  const texts = await Promise.all([1,2,3].map(async page => {
   const content = await (await output.getPage(page)).getTextContent();
   return content.items.map(item => item.str).filter(text => /^Page \d+ of 12$/.test(text));
  }));
  assert.deepEqual(texts, [[1,2,3,5],[6,7,8,9],[10,12]].map(indices => indices.map(i => `Page ${i} of 12`)));
 } finally { await output.destroy(); }
});
test('an unreadable iCloud file gives an actionable error',async()=>{
 await assert.rejects(inspectPdf({size:100,name:'Cloud.pdf',arrayBuffer:async()=>{throw new Error('not downloaded');}}),/Download it to your device/);
});
test('PDF preparation reads a cloud-backed file once and keeps local bytes for upload', async () => {
 const { preparePrintFile } = await import('../src/print-file.mjs');
 const file = new File([samplePDF(3)], 'Cloud slides.pdf', {type:'application/pdf'});
 const bytes = await file.arrayBuffer();
 let reads = 0;
 file.arrayBuffer = async () => {
  assert.equal(++reads, 1);
  return bytes;
 };
 file.slice = () => assert.fail('The source should not be reopened');
 const prepared = await preparePrintFile(file);
 assert.equal(prepared.pdf.pages, 3);
 assert.equal(prepared.pdf.name, file.name);
 assert.deepEqual(new Uint8Array(await prepared.file.arrayBuffer()), samplePDF(3));
});
test('corrupt PDF bytes and oversized files cannot become a selected draft',async()=>{
 const file=new Blob(['%PDF-this is corrupt']);file.name='Broken.pdf';await assert.rejects(inspectPdf(file),/could not be read/);
 await assert.rejects(inspectPdf({size:15*1024*1024+1}),/no larger than 15 MB/);
});

test('a PDF at the 15 MB limit can be selected and previewed', async () => {
 const { preparePrintFile } = await import('../src/print-file.mjs');
 const { openPdf } = await import('../src/pdf.mjs');
 const sample = samplePDF(1);
 const start = new TextDecoder().decode(sample).lastIndexOf('startxref');
 const end = sample.subarray(start);
 const bytes = new Uint8Array(15 * 1024 * 1024);
 bytes.fill(32);
 bytes.set(sample.subarray(0, start));
 bytes.set(end, bytes.length - end.length);
 const prepared = await preparePrintFile(new File([bytes], 'Large design.pdf', { type: 'application/pdf' }));
 assert.equal(prepared.pdf.bytes, bytes.byteLength);
 assert.equal(prepared.pdf.pages, 1);
 const doc = await openPdf(new Uint8Array(await prepared.file.arrayBuffer()));
 try { assert.equal(doc.numPages, 1); }
 finally { await doc.destroy(); }
});

test('file selection uses signatures and image PDFs preserve page proportions',async()=>{
 const {fileKind,imagePdf,preparePrintFile}=await import('../src/print-file.mjs');
 const {openPdf}=await import('../src/pdf.mjs');
 assert.equal(fileKind(new Uint8Array([137,80,78,71,13,10,26,10])),'PNG');
 assert.equal(fileKind(new Uint8Array([255,216,255,224])),'JPG');
 const file = new File([imagePdf(new Uint8Array([255,216,255,217]),600,300)],'Photo.pdf');
 const selected = await preparePrintFile(file);
 const doc = await openPdf(new Uint8Array(await selected.file.arrayBuffer()));
 try {
   assert.equal(doc.numPages,1);
   const page=(await doc.getPage(1)).getViewport({scale:1});
   assert.equal(page.width,288);
   assert.equal(page.height,144);
 } finally { await doc.destroy(); }
 await assert.rejects(preparePrintFile(new File(['Office bytes'],'Report.docx')),/Export Word, PowerPoint, or Excel/);
});

test('a custom image size is embedded into the PDF and resizes from the original proportions',async()=>{
 const {imagePdf,preparePrintFile,readImageSize,resizePrintImage}=await import('../src/print-file.mjs');
 const original=await preparePrintFile(new File([imagePdf(new Uint8Array([255,216,255,217]),600,300)], 'Photo.pdf'));
 const smaller=await resizePrintImage(original.file,original.pdf,37);
 assert.equal(smaller.pdf.imagePercent,37);
 assert.equal(await readImageSize(smaller.file),37);
 const bytes=await smaller.file.text();
 assert.match(bytes,/\/MediaBox \[0 0 288.00 144.00\]/);
 assert.match(bytes,/q 106.560 0 0 53.280 90.720 45.360 cm \/Photo Do Q/);
 assert.notEqual(smaller.pdf.sha256,original.pdf.sha256);
 const restored=await resizePrintImage(smaller.file,smaller.pdf,100);
 assert.equal(restored.pdf.sha256,original.pdf.sha256);
 await assert.rejects(resizePrintImage(original.file,original.pdf,101),/1 to 100%/);
});
