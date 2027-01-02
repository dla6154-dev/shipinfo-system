// 선사 공지 첨부: 사진은 줄여서, PDF는 쪽마다 사진으로 바꿔 올린다 (보는 폰에 PDF 앱이 없어도 되게)
const MAX_PHOTOS = 5, MAX_PAGES = 10, MAX_PDF_MB = 15, MAX_EDGE = 1800;
const PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const fail = (text) => { throw new Error(text); };

const toJpeg = (canvas) => new Promise((ok, no) => canvas.toBlob((b) => b ? ok(b) : no(new Error('사진을 바꾸지 못했습니다.')), 'image/jpeg', 0.85));
function newCanvas(w, h) {
  const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(w), height: Math.round(h) });
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  return { canvas, ctx };
}
async function photoToJpeg(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode().catch(() => fail(`"${file.name}"은 열 수 없는 사진입니다. 화면을 캡처해서 올려주세요.`));
    const scale = Math.min(1, MAX_EDGE / Math.max(img.naturalWidth, img.naturalHeight));
    const { canvas, ctx } = newCanvas(img.naturalWidth * scale, img.naturalHeight * scale);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return await toJpeg(canvas);
  } finally {
    URL.revokeObjectURL(url);
  }
}
async function pdfToJpegs(file, onProgress) {
  if (file.size > MAX_PDF_MB * 1024 * 1024) fail(`PDF는 ${MAX_PDF_MB}MB까지 올릴 수 있습니다.`);
  const pdfjs = await import(`${PDFJS}legacy/build/pdf.min.mjs`).catch(() => fail('PDF를 바꾸는 기능을 불러오지 못했습니다. 인터넷 연결을 확인해 주세요.'));
  // 다른 사이트의 worker는 바로 못 쓰므로 한 번 감싼다
  const workerUrl = URL.createObjectURL(new Blob([`import '${PDFJS}legacy/build/pdf.worker.min.mjs';`], { type: 'text/javascript' }));
  const port = new Worker(workerUrl, { type: 'module' });
  const task = pdfjs.getDocument({
    data: new Uint8Array(await file.arrayBuffer()), worker: new pdfjs.PDFWorker({ port }), isEvalSupported: false,
    cMapUrl: `${PDFJS}cmaps/`, cMapPacked: true, standardFontDataUrl: `${PDFJS}standard_fonts/`,
  });
  try {
    const doc = await task.promise.catch((e) => fail(e?.name === 'PasswordException' ? '암호가 걸린 PDF는 올릴 수 없습니다.' : 'PDF를 열지 못했습니다. 파일을 확인해 주세요.'));
    if (doc.numPages > MAX_PAGES) fail(`PDF는 ${MAX_PAGES}쪽까지 올릴 수 있습니다. (이 파일은 ${doc.numPages}쪽)`);
    const pages = [];
    for (let n = 1; n <= doc.numPages; n += 1) {
      onProgress(`PDF를 사진으로 바꾸는 중입니다 (${n}/${doc.numPages})`);
      const page = await doc.getPage(n);
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: MAX_EDGE / Math.max(base.width, base.height) });
      const { canvas, ctx } = newCanvas(viewport.width, viewport.height);
      await page.render({ canvasContext: ctx, viewport }).promise;
      pages.push(await toJpeg(canvas));
    }
    return pages;
  } finally {
    await task.destroy().catch(() => {});
    port.terminate();
    URL.revokeObjectURL(workerUrl);
  }
}

// 공지 쓰기 화면의 첨부 칸. getFiles()는 올릴 순서대로 [{type, name, blob}]을 준다
export function createNoticePicker(root) {
  let photos = [], pdf = null, busy = false;
  root.innerHTML = `<label class="block w-full cursor-pointer rounded-lg border border-dashed border-slate-500 px-3 py-3 text-center text-sm font-bold text-slate-200"><i class="fa-solid fa-paperclip mr-2"></i>사진·PDF 추가<input type="file" accept="image/*,application/pdf" multiple class="sr-only"></label>
    <p class="mt-1 text-xs text-slate-400">사진 ${MAX_PHOTOS}장, PDF 1개(${MAX_PAGES}쪽)까지. PDF는 사진으로 바뀌어 누구나 볼 수 있습니다.</p>
    <p data-msg role="status" class="text-sm text-amber-300"></p><div data-list class="mt-2 grid grid-cols-3 gap-2"></div>`;
  const input = root.querySelector('input'), msg = root.querySelector('[data-msg]'), list = root.querySelector('[data-list]');
  const thumb = (item) => `<img src="${item.url}" alt="" class="h-24 w-full rounded-lg bg-white object-cover">`;
  const remove = (key, label) => `<button type="button" data-remove="${key}" aria-label="${esc(label)} 빼기" class="absolute right-1 top-1 h-8 w-8 rounded-full bg-black/70 text-white">✕</button>`;
  function draw() {
    list.innerHTML = photos.map((p, i) => `<div class="relative">${thumb(p)}${remove(i, `사진 ${i + 1}`)}</div>`).join('')
      + (pdf ? `<div class="relative">${thumb(pdf.pages[0])}${remove('pdf', pdf.name)}<p class="truncate text-xs text-slate-300">${esc(pdf.name)} (${pdf.pages.length}쪽)</p></div>` : '');
  }
  const item = (blob) => ({ blob, url: URL.createObjectURL(blob) });
  const free = (items) => items.forEach((p) => URL.revokeObjectURL(p.url));
  input.addEventListener('change', async () => {
    const picked = [...input.files];
    input.value = '';
    if (busy || !picked.length) return;
    busy = true;
    input.disabled = true;
    try {
      for (const file of picked) {
        if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
          if (pdf) fail('PDF는 1개만 올릴 수 있습니다. 먼저 올린 것을 빼고 다시 골라주세요.');
          msg.textContent = 'PDF를 여는 중입니다.';
          const pages = await pdfToJpegs(file, (text) => { msg.textContent = text; });
          pdf = { name: file.name, file, pages: pages.map(item) };
        } else if (file.type.startsWith('image/') || /\.(heic|heif)$/i.test(file.name)) {
          if (photos.length >= MAX_PHOTOS) fail(`사진은 ${MAX_PHOTOS}장까지 올릴 수 있습니다.`);
          msg.textContent = '사진을 준비하는 중입니다.';
          photos.push(item(await photoToJpeg(file)));
        } else fail('사진이나 PDF만 올릴 수 있습니다. 한글 파일은 PDF로 저장한 뒤 올려주세요.');
        draw();
      }
      msg.textContent = '';
    } catch (error) {
      console.error('[notice files]', error);
      msg.textContent = error.message;
    }
    busy = false;
    input.disabled = false;
  });
  list.addEventListener('click', (e) => {
    const key = e.target.closest('[data-remove]')?.dataset.remove;
    if (key === undefined || busy) return;
    if (key === 'pdf') { free(pdf.pages); pdf = null; } else free(photos.splice(Number(key), 1));
    msg.textContent = '';
    draw();
  });
  return {
    isBusy: () => busy,
    getFiles: () => [
      ...photos.map((p, i) => ({ type: 'image', name: `사진 ${i + 1}`, blob: p.blob })),
      ...(pdf ? [...pdf.pages.map((p, i) => ({ type: 'image', name: `${pdf.name} ${i + 1}쪽`, blob: p.blob })), { type: 'pdf', name: pdf.name, blob: pdf.file }] : []),
    ],
    reset() { free(photos); if (pdf) free(pdf.pages); photos = []; pdf = null; msg.textContent = ''; draw(); },
  };
}

// 서버가 준 임시 주소로 파일을 올리고, 공지에 적을 목록을 돌려준다
export async function uploadNoticeFiles(files, callAdmin, onProgress) {
  if (!files.length) return [];
  onProgress(`파일을 올리는 중입니다 (0/${files.length})`);
  const { uploads } = await callAdmin('notice-upload', { types: files.map((f) => f.type) });
  for (const [i, file] of files.entries()) {
    const res = await fetch(uploads[i].url, { method: 'PUT', headers: { 'Content-Type': file.type === 'pdf' ? 'application/pdf' : 'image/jpeg' }, body: file.blob }).catch(() => null);
    if (!res?.ok) fail('파일을 올리지 못했습니다. 인터넷 연결을 확인하고 다시 눌러주세요.');
    onProgress(`파일을 올리는 중입니다 (${i + 1}/${files.length})`);
  }
  return files.map((f, i) => ({ path: uploads[i].path, type: f.type, name: f.name }));
}

// 공지 글 아래에 붙는 사진과 '원본 받기'
export function noticeFilesHtml(files = []) {
  const images = files.filter((f) => f.type === 'image' && f.url), pdfs = files.filter((f) => f.type === 'pdf' && f.url);
  return (images.length ? `<div class="mt-3 space-y-2">${images.map((f) => `<button type="button" data-notice-photo="${esc(f.url)}" aria-label="${esc(f.name)} 크게 보기" class="block w-full"><img src="${esc(f.url)}" alt="${esc(f.name)}" loading="lazy" class="w-full rounded-lg bg-white"></button>`).join('')}</div>` : '')
    + pdfs.map((f) => `<a href="${esc(f.url)}" target="_blank" rel="noopener" class="mt-3 inline-flex max-w-full items-center gap-2 rounded-lg border border-slate-500 px-3 py-2 text-sm font-bold text-slate-200"><i class="fa-solid fa-download"></i><span class="truncate">PDF 원본 받기 (${esc(f.name)})</span></a>`).join('');
}

// 사진을 누르면 화면 전체로 보고, 한 번 더 누르면 확대한다. dialog라서 폰의 뒤로 가기로도 닫힌다
document.addEventListener('click', (e) => {
  const button = e.target.closest?.('[data-notice-photo]');
  if (!button) return;
  const dialog = document.createElement('dialog');
  dialog.style.cssText = 'position:fixed;inset:0;width:100vw;height:100dvh;max-width:none;max-height:none;margin:0;padding:0;border:0;background:#000;overflow:auto';
  dialog.innerHTML = `<button type="button" aria-label="닫기" style="position:fixed;right:12px;top:12px;z-index:1;width:44px;height:44px;border-radius:50%;background:rgba(0,0,0,.7);color:#fff;font-size:20px">✕</button>
    <div style="min-height:100%;display:flex"><img alt="" style="margin:auto;width:100%;max-width:none;cursor:zoom-in"></div>`;
  const img = dialog.querySelector('img');
  img.src = button.dataset.noticePhoto;
  const fit = () => { img.style.width = `${Math.min(innerWidth, innerHeight * img.naturalWidth / img.naturalHeight)}px`; };
  let zoomed = false;
  img.onload = fit;
  img.onclick = (ev) => {
    const box = img.getBoundingClientRect(), x = (ev.clientX - box.left) / box.width, y = (ev.clientY - box.top) / box.height;
    zoomed = !zoomed;
    if (zoomed) img.style.width = `${box.width * 2.5}px`; else fit();
    img.style.cursor = zoomed ? 'zoom-out' : 'zoom-in';
    if (zoomed) dialog.scrollTo(x * img.offsetWidth - innerWidth / 2, y * img.offsetHeight - innerHeight / 2);
  };
  dialog.querySelector('button').onclick = () => dialog.close();
  dialog.onclose = () => dialog.remove();
  document.body.append(dialog);
  dialog.showModal();
});
