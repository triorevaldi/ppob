(() => {
  'use strict';
  // Standard-color prices are IDR 1,000 / 1,500 / 2,000 / 2,500 / 3,000.
  // Photo-paper prices use the same proportions of the IDR 10,000 full-page baseline.
  const PRICE_TIERS = { small: 1/3, medium: 0.50, 'medium-large': 2/3, large: 5/6, full: 1.00 };
  const TIER_LABELS = { small: 'Small', medium: 'Medium', 'medium-large': 'Medium large', large: 'Large', full: 'Full A4' };
  const BASE_PRICES = { standard: 3000, photo: 10000 };
  let printMode = 'standard';
  const DPI = 96, MM_PER_INCH = 25.4;
  const A4 = { portrait: [210,297], landscape: [297,210] };
  const canvas = document.getElementById('page');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const analysisCanvas = document.createElement('canvas');
  const analysisCtx = analysisCanvas.getContext('2d', { willReadFrequently: true });
  const $ = id => document.getElementById(id);
  $('uploadImageButton').addEventListener('click', () => $('uploadImageInput').click());
  $('uploadImageInput').addEventListener('change', e => {
    const files = Array.from(e.target.files || []);
    files.forEach(loadFile);
    e.target.value = '';
  });
  const imageUpload = document.createElement('input');
  imageUpload.type = 'file';
  imageUpload.accept = 'image/*';
  imageUpload.hidden = true;
  document.body.appendChild(imageUpload);
  let uploadTargetId = null;
  imageUpload.addEventListener('change', () => {
    const file = imageUpload.files && imageUpload.files[0];
    const target = objects.find(o => o.id === uploadTargetId);
    if (file && target && file.type.startsWith('image/')) {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(canvas.width * 0.78 / img.width, canvas.height * 0.78 / img.height, 1);
        if (target.src && target.src.startsWith('blob:')) URL.revokeObjectURL(target.src);
        target.image = img;
        target.src = url;
        target.name = file.name;
        target.originalW = img.width;
        target.originalH = img.height;
        target.w = img.width * scale;
        target.h = img.height * scale;
        target.x = (canvas.width - target.w) / 2;
        target.y = (canvas.height - target.h) / 2;
        selectedId = target.id;
        draw();
        setStatus('Image replaced · calculating page estimate');
      };
      img.onerror = () => { URL.revokeObjectURL(url); setStatus('Could not load ' + file.name); };
      img.src = url;
    }
    imageUpload.value = '';
    uploadTargetId = null;
  });
  let objects = [], selectedId = null, nextId = 1, drag = null, analysisTimer = null, lastAnalysis = null;
  let orientation = 'portrait';
  const money = n => 'IDR ' + Math.round(n).toLocaleString('id-ID');
  const pageDims = () => A4[orientation].map(mm => Math.round(mm / MM_PER_INCH * DPI));
  const setStatus = msg => { $('status').textContent = msg; };

  function resizeCanvas() {
    const oldW = canvas.width, oldH = canvas.height;
    const [w,h] = pageDims();
    canvas.width = w; canvas.height = h;
    // Preserve each image's physical size and shift its position with the page center.
    for (const o of objects) {
      o.x = Math.max(0, Math.min(w - o.w, o.x + (w - oldW) / 2));
      o.y = Math.max(0, Math.min(h - o.h, o.y + (h - oldH) / 2));
    }
    $('pageSize').textContent = A4[orientation].join(' × ') + ' mm';
    draw();
  }
  function getObject(id) { return objects.find(o => o.id === id); }
  function draw() {
    ctx.clearRect(0,0,canvas.width,canvas.height);
    ctx.fillStyle = '#fff'; ctx.fillRect(0,0,canvas.width,canvas.height);
    for (const o of objects) {
      ctx.drawImage(o.image,o.x,o.y,o.w,o.h);
      if (o.id === selectedId) {
        ctx.save(); ctx.strokeStyle = '#159b78'; ctx.lineWidth = Math.max(2,canvas.width/397);
        ctx.setLineDash([7,4]); ctx.strokeRect(o.x,o.y,o.w,o.h); ctx.setLineDash([]);
        const s = Math.max(10,canvas.width/65);
        ctx.fillStyle = '#159b78'; ctx.fillRect(o.x+o.w-s,o.y+o.h-s,s,s);
        ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.strokeRect(o.x+o.w-s+2,o.y+o.h-s+2,s-4,s-4);
        ctx.restore();
      }
    }
    updateSelectionUI();
    scheduleAnalysis();
  }
  function updateSelectionUI() {
    const selected = getObject(selectedId);
    $('objectList').innerHTML = '';
    if (!objects.length) {
      $('objectList').innerHTML = '<div class="empty">No images yet. Paste or add an image to begin.</div>';
      return;
    }
    objects.forEach((o,i) => {
      const item = document.createElement('div');
      item.className = 'object-item' + (o.id === selectedId ? ' active' : '');
      const thumb = document.createElement('img'); thumb.src = o.src; thumb.alt = '';
      const name = document.createElement('span'); name.className = 'object-name'; name.textContent = o.name || ('Image ' + (i+1));
      const choose = document.createElement('button'); choose.textContent = 'Select'; choose.addEventListener('click',e=>{e.stopPropagation();selectedId=o.id;draw();});
      item.append(thumb,name,choose);
      item.addEventListener('click',()=>{selectedId=o.id;draw();uploadTargetId=o.id;imageUpload.value='';imageUpload.click();});
      item.setAttribute('role','button'); item.setAttribute('tabindex','0');
      item.setAttribute('aria-label','Tap to replace '+(o.name||('Image '+(i+1))));
      item.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();item.click();}});
      $('objectList').append(item);
    });
  }
  function scheduleAnalysis() {
    clearTimeout(analysisTimer);
    analysisTimer = setTimeout(analyze, 180);
  }
  function analyze() {
    analysisCanvas.width = canvas.width; analysisCanvas.height = canvas.height;
    analysisCtx.fillStyle = '#fff'; analysisCtx.fillRect(0,0,canvas.width,canvas.height);
    for (const o of objects) analysisCtx.drawImage(o.image,o.x,o.y,o.w,o.h);
    const {data} = analysisCtx.getImageData(0,0,analysisCanvas.width,analysisCanvas.height);
    let cSum=0,mSum=0,ySum=0,kSum=0,inkSum=0,printedInkSum=0,occupied=0;
    const total = data.length / 4;
    for (let i=0;i<data.length;i+=4) {
      const r=data[i]/255,g=data[i+1]/255,b=data[i+2]/255;
      const k=1-Math.max(r,g,b);
      let c=0,m=0,y=0;
      if (k < 0.999999) {
        c=(1-r-k)/(1-k); m=(1-g-k)/(1-k); y=(1-b-k)/(1-k);
      }
      cSum+=c; mSum+=m; ySum+=y; kSum+=k;
      const pixelInk=Math.min(1,c+m+y+k);
      inkSum+=pixelInk;
      // Count ink density only inside pixels classified as printed area.
      // This excludes white space and near-white anti-aliasing noise.
      if (Math.max(255-data[i],255-data[i+1],255-data[i+2]) >= 12) {
        occupied++;
        printedInkSum+=pixelInk;
      }
    }
    const occupancy = occupied/total;
    const inkCoverage = inkSum/total;
    const density = occupied ? printedInkSum/occupied : 0;
    const isBlank = occupied === 0;
    let tier = 'small';
    if (occupancy >= 0.80) tier = 'full';
    else if (occupancy >= 0.65) tier = 'large';
    else if (occupancy >= 0.50) tier = 'medium-large';
    else if (occupancy >= 0.30) tier = 'medium';
    const basePrice = BASE_PRICES[printMode];
    const priceForTier = key => Math.round((basePrice * PRICE_TIERS[key]) / 100) * 100;

    // Photo paper is consumed along the printer feed direction, not by page area.
    // Portrait feeds by image height; landscape feeds by image width. For multiple
    // objects, use their combined span along that axis (side-by-side objects share
    // the same feed length; objects in separate rows extend the consumed length).
    const feedStart = objects.length
      ? Math.min(...objects.map(o => orientation === 'portrait' ? o.y : o.x))
      : 0;
    const feedEnd = objects.length
      ? Math.max(...objects.map(o => orientation === 'portrait' ? o.y + o.h : o.x + o.w))
      : 0;
    const pageFeedLength = orientation === 'portrait' ? canvas.height : canvas.width;
    const usedFeedLength = Math.max(0, feedEnd - feedStart);
    const photoPrice = usedFeedLength / pageFeedLength * BASE_PRICES.photo;
    // Round photo-paper charges upward to the next available IDR 500 denomination.
    const roundedPhotoPrice = Math.ceil(photoPrice / 500) * 500;
    const autoPrice = isBlank ? 0 : (printMode === 'photo' ? roundedPhotoPrice : priceForTier(tier));
    const price = autoPrice;
    const pct = n => (n/total*100).toFixed(1)+'%';
    $('coverage').textContent=(inkCoverage*100).toFixed(1)+'%';
    $('coverageBar').style.width=Math.min(100,inkCoverage*100)+'%';
    $('occupiedArea').textContent=(occupancy*100).toFixed(1)+'%';
    $('inkDensity').textContent=(density*100).toFixed(1)+'%';
    $('cyan').textContent=pct(cSum); $('magenta').textContent=pct(mSum);
    $('yellow').textContent=pct(ySum); $('black').textContent=pct(kSum);
    $('cyanBar').style.width=Math.min(100,cSum/total*100)+'%';
    $('magentaBar').style.width=Math.min(100,mSum/total*100)+'%';
    $('yellowBar').style.width=Math.min(100,ySum/total*100)+'%';
    $('blackBar').style.width=Math.min(100,kSum/total*100)+'%';
    $('tierName').textContent = isBlank
      ? 'Blank · No printable content'
      : printMode === 'photo'
        ? (orientation === 'portrait' ? 'Photo paper · feed length uses image height' : 'Photo paper · feed length uses image width')
        : TIER_LABELS[tier] + ' · Standard color by occupied page area';
    $('basePrice').textContent=money(basePrice);
    $('standardPricingTiers').hidden = printMode === 'photo';
    $('pricingExplanation').textContent = printMode === 'photo'
      ? 'Photo paper: price = used feed length ÷ full page feed length × IDR 10,000. Portrait uses image height; landscape uses image width.'
      : 'Standard color pricing is based on occupied page-area tiers. Ink measurements are informational only.';
    $('smallPrice').textContent=money(priceForTier('small'));
    $('mediumPrice').textContent=money(priceForTier('medium'));
    $('mediumLargePrice').textContent=money(priceForTier('medium-large'));
    $('largePrice').textContent=money(priceForTier('large'));
    $('fullPrice').textContent=money(priceForTier('full'));
    $('finalPrice').textContent=money(price);
    $('rawPrice').textContent = isBlank
      ? 'Blank page · no print charge'
      : printMode === 'photo'
        ? 'Used feed length: ' + (usedFeedLength / pageFeedLength * (orientation === 'portrait' ? 297 : 210)).toFixed(1) + ' mm · IDR 10,000 per full feed length'
        : 'Automatic estimate based on occupied area';
    lastAnalysis={occupancy,density,inkCoverage,tier,autoPrice,price,isBlank,usedFeedLength};
    setStatus('Analyzed just now · live estimate enabled');
  }
  function addImage(image, name='Pasted image', src=null) {
    const maxW=canvas.width*.78, maxH=canvas.height*.78;
    const scale=Math.min(maxW/image.width,maxH/image.height,1);
    const w=Math.max(1,image.width*scale),h=Math.max(1,image.height*scale);
    const o={id:nextId++,image,name,src:src||image.src,originalW:image.width,originalH:image.height,x:(canvas.width-w)/2,y:(canvas.height-h)/2,w,h};
    objects.push(o); selectedId=o.id; draw(); setStatus('Image added · calculating page estimate');
  }
  function loadFile(file) {
    if (!file || !file.type.startsWith('image/')) return;
    const url=URL.createObjectURL(file), img=new Image();
    img.onload=()=>{addImage(img,file.name,url);};
    img.onerror=()=>{URL.revokeObjectURL(url);setStatus('Could not load '+file.name);};
    img.src=url;
  }
  function canvasPoint(e) {
    const r=canvas.getBoundingClientRect();
    return {x:(e.clientX-r.left)*canvas.width/r.width,y:(e.clientY-r.top)*canvas.height/r.height};
  }
  function hitTest(p) {
    for(let i=objects.length-1;i>=0;i--){
      const o=objects[i];
      if(p.x>=o.x && p.x<=o.x+o.w && p.y>=o.y && p.y<=o.y+o.h) return o;
    }
    return null;
  }
  canvas.addEventListener('pointerdown',e=>{
    const p=canvasPoint(e), o=getObject(selectedId);
    if(o){
      const hs=Math.max(14,canvas.width/55);
      if(p.x>=o.x+o.w-hs && p.y>=o.y+o.h-hs && p.x<=o.x+o.w+hs && p.y<=o.y+o.h+hs){
        drag={type:'resize',id:o.id,startX:p.x,startY:p.y,startW:o.w,startH:o.h,ratio:o.w/o.h}; canvas.setPointerCapture(e.pointerId); return;
      }
    }
    const hit=hitTest(p);
    if(hit){selectedId=hit.id;drag={type:'move',id:hit.id,lastX:p.x,lastY:p.y};canvas.setPointerCapture(e.pointerId);}
    else {selectedId=null;drag=null;}
    draw();
  });
  canvas.addEventListener('pointermove',e=>{
    if(!drag)return;
    const p=canvasPoint(e),o=getObject(drag.id); if(!o)return;
    if(drag.type==='move'){
      o.x=Math.max(0,Math.min(canvas.width-o.w,o.x+p.x-drag.lastX));
      o.y=Math.max(0,Math.min(canvas.height-o.h,o.y+p.y-drag.lastY));
      drag.lastX=p.x;drag.lastY=p.y;
    } else {
      const newW=Math.max(24,Math.min(canvas.width-o.x,drag.startW+(p.x-drag.startX)));
      const newH=newW/drag.ratio;
      const scale=Math.min(1,(canvas.height-o.y)/newH);
      o.w=newW*scale;o.h=newH*scale;
    }
    draw();
  });
  const stopDrag=()=>{drag=null;};
  canvas.addEventListener('pointerup',stopDrag);canvas.addEventListener('pointercancel',stopDrag);
  document.addEventListener('paste',e=>{
    const items=[...(e.clipboardData?.items||[])];
    const imageItem=items.find(item=>item.type.startsWith('image/'));
    if(imageItem){const file=imageItem.getAsFile();if(file)loadFile(file);e.preventDefault();}
  });
  function rotateSelected(direction) {
    const o=getObject(selectedId);if(!o)return;
    const oldW=o.w, oldH=o.h;
    const centerX=o.x+oldW/2, centerY=o.y+oldH/2;
    o.w=oldH;o.h=oldW;
    o.x=Math.max(0,Math.min(canvas.width-o.w,centerX-o.w/2));
    o.y=Math.max(0,Math.min(canvas.height-o.h,centerY-o.h/2));
    const temp=document.createElement('canvas');temp.width=o.image.height;temp.height=o.image.width;
    const t=temp.getContext('2d');
    t.translate(temp.width/2,temp.height/2);
    t.rotate(direction === 'clockwise' ? Math.PI/2 : -Math.PI/2);
    t.drawImage(o.image,-o.image.width/2,-o.image.height/2);
    const rotated=new Image();
    rotated.onload=()=>{o.image=rotated;[o.originalW,o.originalH]=[o.originalH,o.originalW];draw();};
    rotated.src=temp.toDataURL();
  }
  function clearPageWithConfirmation() {
    if(!objects.length)return;
    if(!confirm('Clear all images from this page? This cannot be undone.'))return;
    objects.forEach(o=>{if(o.src&&o.src.startsWith('blob:'))URL.revokeObjectURL(o.src);});
    objects=[];selectedId=null;draw();setStatus('Page cleared');
  }
  function toggleOrientation() {
    orientation=orientation==='portrait'?'landscape':'portrait';
    resizeCanvas();
    setStatus('Page orientation: '+orientation);
  }
  function fitSelectedToPage() {
    const o=getObject(selectedId);if(!o)return;
    const scale=Math.min(canvas.width*.9/o.image.width,canvas.height*.9/o.image.height);
    o.w=o.image.width*scale;o.h=o.image.height*scale;
    if (orientation === 'portrait') {
      // Portrait feed direction is vertical: preserve Y and center horizontally.
      o.y=Math.max(0,Math.min(canvas.height-o.h,o.y));
      o.x=(canvas.width-o.w)/2;
    } else {
      // Landscape feed direction is horizontal: preserve X and center vertically.
      o.x=Math.max(0,Math.min(canvas.width-o.w,o.x));
      o.y=(canvas.height-o.h)/2;
    }
    draw();
  }
  const imageSizeDialog = $('imageSizeDialog');
  let imageSizeRatio = 1;
  function currentImageSizeValues() {
    const o = getObject(selectedId);
    if (!o) return null;
    const unit = $('imageSizeUnit').value;
    const factor = unit === 'cm' ? 2.54 / DPI : 100;
    const baseW = unit === 'cm' ? 1 : o.originalW;
    const baseH = unit === 'cm' ? 1 : o.originalH;
    return {
      width: unit === 'cm' ? o.w * factor : o.w / baseW * 100,
      height: unit === 'cm' ? o.h * factor : o.h / baseH * 100
    };
  }
  function updateImageSizeUnitLabels() {
    const unit = $('imageSizeUnit').value === 'cm' ? 'cm' : '%';
    $('imageWidthUnit').textContent = unit;
    $('imageHeightUnit').textContent = unit;
  }
  function syncImageSizeFields(changed) {
    if (!$('keepAspectRatio').checked) return;
    const unit = $('imageSizeUnit').value;
    const width = Number($('imageWidth').value);
    const height = Number($('imageHeight').value);
    if (changed === 'width' && Number.isFinite(width)) {
      $('imageHeight').value = (unit === 'cm'
        ? width / imageSizeRatio : width).toFixed(2);
    } else if (changed === 'height' && Number.isFinite(height)) {
      $('imageWidth').value = (unit === 'cm'
        ? height * imageSizeRatio : height / imageSizeRatio).toFixed(2);
    }
  }
  function openImageSizeDialog() {
    const o = getObject(selectedId);
    if (!o) { setStatus('Select an image before opening Image size'); return; }
    imageSizeRatio = o.originalW / o.originalH;
    $('imageSizeUnit').value = 'percent';
    $('keepAspectRatio').checked = true;
    const values = currentImageSizeValues();
    $('imageWidth').value = values.width.toFixed(2);
    $('imageHeight').value = $('keepAspectRatio').checked ? values.width.toFixed(2) : values.height.toFixed(2);
    $('imageSizeOriginal').textContent = 'Original image: ' + o.originalW + ' × ' + o.originalH + ' px';
    updateImageSizeUnitLabels();
    imageSizeDialog.showModal();
    $('imageWidth').focus();
    $('imageWidth').select();
  }
  $('imageSizeUnit').addEventListener('change', () => {
    const o = getObject(selectedId);
    if (!o) return;
    const unit = $('imageSizeUnit').value;
    const widthValue = unit === 'cm' ? o.w / DPI * 2.54 : o.w / o.originalW * 100;
    const heightValue = unit === 'cm'
      ? ($('keepAspectRatio').checked ? widthValue / imageSizeRatio : o.h / DPI * 2.54)
      : ($('keepAspectRatio').checked ? widthValue : o.h / o.originalH * 100);
    $('imageWidth').value = widthValue.toFixed(2);
    $('imageHeight').value = heightValue.toFixed(2);
    updateImageSizeUnitLabels();
  });
  $('imageWidth').addEventListener('input', () => syncImageSizeFields('width'));
  $('imageHeight').addEventListener('input', () => syncImageSizeFields('height'));
  $('keepAspectRatio').addEventListener('change', () => {
    if ($('keepAspectRatio').checked) syncImageSizeFields('width');
  });
  function closeImageSizeDialog() { imageSizeDialog.close(); }
  $('closeImageSizeDialog').addEventListener('click', closeImageSizeDialog);
  $('cancelImageSize').addEventListener('click', closeImageSizeDialog);
  $('imageSizeForm').addEventListener('submit', e => {
    e.preventDefault();
    const o = getObject(selectedId);
    if (!o) { closeImageSizeDialog(); return; }
    let width = Number($('imageWidth').value), height = Number($('imageHeight').value);
    if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
      setStatus('Enter valid width and height values greater than zero');
      return;
    }
    if ($('imageSizeUnit').value === 'cm') {
      width = width / 2.54 * DPI;
      height = height / 2.54 * DPI;
    } else {
      width = o.originalW * width / 100;
      height = o.originalH * height / 100;
    }
    if ($('keepAspectRatio').checked) height = width / imageSizeRatio;
    o.w = width;
    o.h = height;
    o.x = Math.max(0, Math.min(canvas.width - o.w, o.x));
    o.y = Math.max(0, Math.min(canvas.height - o.h, o.y));
    draw();
    closeImageSizeDialog();
    setStatus('Image size updated · calculating page estimate');
  });

  function printA4Page() {
    const printPage = $('printPage');
    const printCanvas = $('printCanvas');
    const printCtx = printCanvas.getContext('2d');

    // Rebuild the print target from the page objects, excluding editor selection UI.
    printCanvas.width = canvas.width;
    printCanvas.height = canvas.height;
    printCtx.fillStyle = '#fff';
    printCtx.fillRect(0, 0, printCanvas.width, printCanvas.height);
    for (const o of objects) {
      printCtx.drawImage(o.image, o.x, o.y, o.w, o.h);
    }

    const [pageWidth, pageHeight] = A4[orientation];
    const printStyle = document.getElementById('dynamicPrintPageStyle') || document.createElement('style');
    printStyle.id = 'dynamicPrintPageStyle';
    printStyle.textContent = `@page { size: ${pageWidth}mm ${pageHeight}mm; margin: 0; }
      @media print {
        body.is-printing>#printPage { width: ${pageWidth}mm !important; height: ${pageHeight}mm !important; }
        body.is-printing>#printPage #printCanvas { width: ${pageWidth}mm !important; height: ${pageHeight}mm !important; }
      }`;
    if (!printStyle.parentNode) document.head.appendChild(printStyle);

    // Explicitly enter print mode so every editor element is excluded.
    document.body.classList.add('is-printing');
    printPage.setAttribute('aria-hidden', 'false');
    requestAnimationFrame(() => window.print());
  }

  window.addEventListener('afterprint', () => {
    document.body.classList.remove('is-printing');
    $('printPage').setAttribute('aria-hidden', 'true');
  });
  $('printPageButton').addEventListener('click', printA4Page);

  $('printMode').addEventListener('change',e=>{printMode=e.target.value;analyze();});
  const dropZone=$('dropZone'),overlay=$('dropOverlay');
  let dragDepth=0;
  document.addEventListener('dragenter',e=>{if(e.dataTransfer?.types.includes('Files')){dragDepth++;overlay.classList.add('show');}});
  document.addEventListener('dragleave',()=>{dragDepth=Math.max(0,dragDepth-1);if(!dragDepth)overlay.classList.remove('show');});
  document.addEventListener('dragover',e=>{if(e.dataTransfer?.types.includes('Files'))e.preventDefault();});
  document.addEventListener('drop',e=>{
    if([...e.dataTransfer.files].some(f=>f.type.startsWith('image/'))){e.preventDefault();[...e.dataTransfer.files].forEach(loadFile);}
    dragDepth=0;overlay.classList.remove('show');
  });
  $('themeToggle').addEventListener('click',()=>{
    const light=document.body.dataset.theme !== 'light';
    document.body.dataset.theme=light?'light':'dark';
    $('themeToggle').textContent=light?'☾ Dark mode':'☀ Light mode';
    $('themeToggle').setAttribute('aria-label',light?'Switch to dark theme':'Switch to light theme');
    $('themeToggle').setAttribute('aria-pressed',String(light));
  });
  // Capture F4 at the window level so browser/page controls or other handlers
  // cannot prevent the image-size shortcut from reaching the calculator handler.
  window.addEventListener('keydown', e => {
    const isF4 = e.key === 'F4' || e.code === 'F4' || e.keyCode === 115;
    const target = e.target;
    const typing = target && (target.isContentEditable || ['INPUT','TEXTAREA','SELECT'].includes(target.tagName));
    if (!isF4 || typing || e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (!imageSizeDialog.open) openImageSizeDialog();
  }, true);

  document.addEventListener('keydown',e=>{
    const target=e.target;
    const typing=target && (target.isContentEditable || ['INPUT','TEXTAREA','SELECT'].includes(target.tagName));
    if(e.key === 'F4' && !typing && !e.altKey && !e.ctrlKey && !e.metaKey){e.preventDefault();openImageSizeDialog();return;}
    if(typing || e.altKey || e.ctrlKey || e.metaKey) return;

    if(e.key==='Delete' && e.shiftKey){
      e.preventDefault();
      clearPageWithConfirmation();
    } else if(e.key==='Delete'){
      if(getObject(selectedId)){
        e.preventDefault();
        objects=objects.filter(o=>o.id!==selectedId);selectedId=null;draw();setStatus('Selected image removed');
      }
    } else if(e.key.toLowerCase()==='r'){
      e.preventDefault();
      toggleOrientation();
    } else if(e.key.toLowerCase()==='f'){
      if(getObject(selectedId)){e.preventDefault();fitSelectedToPage();}
    } else if(e.key==='ArrowRight'){
      if(getObject(selectedId)){e.preventDefault();rotateSelected('clockwise');}
    } else if(e.key==='ArrowLeft'){
      if(getObject(selectedId)){e.preventDefault();rotateSelected('counterclockwise');}
    }
  });
  resizeCanvas(); analyze();
})();
