(async()=>{
  try{
    let rows = null;
    const previewRaw = localStorage.getItem('kotwari_admin_preview_catalog');
    if(previewRaw){
      try{ rows = JSON.parse(previewRaw); }catch(e){}
    }
    if(!Array.isArray(rows)){
      const res = await fetch('catalog-data/products.json',{cache:'no-store'});
      if(!res.ok) return;
      rows = await res.json();
    }
    const rawRows = Array.isArray(rows) ? rows : [];
    const previewImgs = (()=>{ try{ return JSON.parse(localStorage.getItem('kotwari_admin_preview_images')||'{}'); }catch(e){ return {}; } })();
    rows = rawRows.filter(p => p && p.published !== false).map(p => ({
      ...p,
      primaryImage: previewImgs[p.primaryImage] || p.primaryImage,
      galleryImages: (p.galleryImages||[]).map(g => previewImgs[g] || g)
    }));

    const map = new Map(rows.map(p=>[p.filename,p]));
    const unpublishedSet = new Set(rawRows.filter(p => p && p.published === false).map(p => p.filename));
    const resolveBadge = (p) => {
      if(p && p.restocked) return 'Restocked';
      if(p && p.addedAt){
        const ageMs = Date.now() - Date.parse(p.addedAt);
        if(!isNaN(ageMs) && ageMs >= 0 && ageMs <= 3 * 86400000) return 'New Added';
      }
      return (p && (p.badge || p.categoryLabel || p.category)) || '';
    };
    const rawPage = (location.pathname.split('/').pop() || 'index.html').split('?')[0].split('#')[0];
    const page = rawPage.endsWith('.html') ? rawPage : (rawPage + '.html');
    const categories = { 'fmcg.html':['spices','staples','snacks','pickles','oils','beverages'], 'dairy.html':['dairy'], 'eggs.html':['eggs'], 'water.html':['water'] };
    const el = (tag,text)=>{const n=document.createElement(tag);if(text)n.textContent=text;return n};

    if(page.startsWith('product-') && unpublishedSet.has(page)){
      const mainEl = document.querySelector('main');
      if(mainEl) mainEl.replaceChildren(el('h1','This product is no longer available.'));
      return;
    }

    if(page.startsWith('product-') && map.get(page)?.modified){
      const p = map.get(page);
      const set = (q,v)=>{const n=document.querySelector(q);if(n)n.textContent=v||''};
      set('.product-title',p.name);
      set('.product-sub',p.subtitle);
      set('.product-desc',p.desc);
      set('.badge-overlay',p.badge);
      set('.packs-box p',p.packs);
      set('.brand-pill',p.brand);
      const hb = document.querySelector('.halal-badge');
      if(hb) hb.hidden = !p.halal;
      const main = document.querySelector('#mainImage');
      if(main){ main.src = p.primaryImage; main.alt = p.name; }
      const thumbs = document.querySelector('.gallery-thumbs');
      if(thumbs){
        thumbs.replaceChildren();
        for(const src of p.galleryImages||[]){
          const b = el('button'); b.type='button'; b.className='thumb-btn'; b.dataset.img=src;
          const i = el('img'); i.src=src; i.alt=p.name;
          b.append(i);
          b.onclick = ()=>{ if(typeof switchImage==='function') switchImage(src,b); else if(main) main.src=src; };
          thumbs.append(b);
        }
      }
      const tags = document.querySelector('.spec-tags');
      if(tags){
        tags.replaceChildren();
        for(const t of p.tags||[]){ const n=el('span',t); n.className='spec-pill'; tags.append(n); }
      }
      document.title = p.name + ' | Kotwari';
    }

    if(categories[page]){
      for(const a of document.querySelectorAll('a[href^="product-"]')){
        const href = a.getAttribute('href');
        const p = map.get(href);
        if(!p || p.modified){
          const card = a.closest('article,.product-card,.related-card,.catalog-card,.product-box');
          if(card) card.hidden = true; else a.hidden = true;
        } else {
          const card = a.closest('.product-box');
          const badgeLabel = resolveBadge(p);
          if(card && (badgeLabel === 'New Added' || badgeLabel === 'Restocked')){
            const catSpan = card.querySelector('.product-box-cat');
            if(catSpan && !catSpan.dataset.labeled){
              catSpan.dataset.labeled = '1';
              const tag = el('span', badgeLabel);
              tag.style.cssText = badgeLabel === 'New Added'
                ? 'display:inline-block;margin-left:8px;padding:2px 8px;border-radius:999px;background:#1b6e44;color:#fff;font-size:.7rem;font-weight:700;vertical-align:middle'
                : 'display:inline-block;margin-left:8px;padding:2px 8px;border-radius:999px;background:#c5a15b;color:#092840;font-size:.7rem;font-weight:700;vertical-align:middle';
              catSpan.append(tag);
            }
          }
        }
      }

      const customOrModified = rows.filter(p => categories[page].includes(p.category) && (p.modified || !document.querySelector('a[href="'+p.filename+'"]')));
      const fallbackList = [];

      const buildCard = (p) => {
        const card = el('div');
        card.className = 'product-box';
        const img = el('img');
        img.className = 'product-box-img';
        img.src = p.primaryImage;
        img.alt = p.name;
        img.loading = 'lazy';
        const body = el('div');
        body.className = 'product-box-body';
        const badgeText = resolveBadge(p);
        const cat = el('span', badgeText + ' • ' + (p.brand || 'Kotwari'));
        cat.className = 'product-box-cat';
        const title = el('h4', p.name);
        const sub = el('p', p.subtitle || p.desc || '');
        const link = el('a', 'Specs →');
        link.className = 'btn btn-outline';
        link.href = p.filename;
        body.append(cat, title, sub, link);
        card.append(img, body);
        return card;
      };

      for(const p of customOrModified){
        let targetGrid = null;
        if(page === 'fmcg.html'){
          const sec = document.getElementById(p.category);
          targetGrid = sec ? (sec.querySelector('.grid') || sec.querySelector('.wrap')) : null;
        } else {
          targetGrid = document.querySelector('main .grid');
        }
        if(targetGrid){
          targetGrid.prepend(buildCard(p));
        } else {
          fallbackList.push(p);
        }
      }

      if(fallbackList.length > 0){
        const section = el('section');
        section.className = 'live-catalog wrap';
        section.style.padding = '48px 0';
        section.append(el('h2','Updated Product Catalogue'));
        const grid = el('div');
        grid.className = 'live-catalog-grid';
        for(const p of fallbackList){
          const a = el('a'); a.className='live-catalog-card'; a.href=p.filename;
          const i = el('img'); i.src=p.primaryImage; i.alt=p.name; i.loading='lazy';
          a.append(i, el('h3',p.name), el('p',p.subtitle), el('span','View product →'));
          grid.append(a);
        }
        section.append(grid);
        document.querySelector('main')?.append(section);
      }
    }
  }catch(e){
    console.warn('Catalogue unavailable',e);
  }
})();
