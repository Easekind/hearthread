const sortOptions = {recent:'最近阅读', added:'最近添加', title:'书名排序'};
let popupAnchor = null;
let previousView = 'grid';

function matchesBook(book, queryText) {
  const author = book.author.replace(' / 示例文档', '');
  return [book.title, book.en, author].some(value =>
    value.replace(/\s+/g, ' ').toLowerCase().includes(queryText));
}

function fieldOptions(id) {
  if (id==='preference-section') return Object.entries(settingNames);
  if (id==='locale') return ['English','简体中文'].map(name=>[name,name]);
  if (id==='import-folder' || id==='move-folder') return [['','全部分类'],...folders.map(name=>[name,name])];
  if (id==='reading-font') return [['default','系统默认'], ...Object.entries(readingFonts[fontCategory].fonts).filter(([name])=>hasSystemFont(name)), ...(sampleFontImported?[['Sora','Sora（已导入）']]:[])];
  return [['serif','衬线'],['sans','无衬线']];
}

function fieldMenu(id,label,initial,symbol='') {
  const options=fieldOptions(id);
  const [value,title]=options.find(([key])=>key===initial) || options[0];
  return `<button type="button" class="tool-trigger field-trigger" data-library-menu="field" id="${id}"
    title="${esc(title)}" data-label="${esc(label)}" aria-haspopup="menu" aria-expanded="false" aria-label="${esc(label+'，'+title)}" value="${esc(value)}">
    ${symbol?icon(symbol):''}<span>${esc(title)}</span>${icon('down')}</button>`;
}

function libraryTools() {
  function trigger(kind, symbol, title, label) {
    return `<button class="tool-trigger" type="button" data-library-menu="${kind}" aria-haspopup="menu" aria-expanded="false" title="${esc(title)}" aria-label="${label}，${esc(title)}">${icon(symbol)}<span>${esc(title)}</span>${icon('down')}</button>`;
  }
  return `<div class="wall-toolbar library-tools"><span class="toolbar-summary">${query ? '“'+esc(query)+'” 的搜索结果' : ''}</span>
    <div class="library-tool-actions">${trigger('folder','folder',folderFilter || '全部分类','按分类筛选')}
    ${trigger('sort','sort',sortOptions[sort],'藏书排序')}
    ${batch ? '' : `<button class="tool-trigger manage-library" type="button" data-action="batch">${icon('manage')}管理藏书</button>`}</div></div>`;
}

function toggleManagement() {
  if (!batch) previousView = view;
  batch = !batch;
  view = batch ? 'list' : previousView;
  selected.clear();
  render();
  document.querySelector(batch ? '[data-action="select-all"]' : '.manage-library')?.focus();
}

function managementBar(list) {
  const all = list.length && list.every(b => selected.has(b.id));
  const operations = [['bulk-move','moveBook','移动'],['bulk-export','exportBook','导出'],['bulk-delete','trash','删除']];
  return `<section class="selection-bar" aria-label="批量管理"><div class="selection-state">
    <button type="button" data-action="select-all" ${list.length?'':'disabled'}>${all?'取消全选':'全选'}</button>
    <span role="status">已选 <b>${selected.size}</b> 本</span></div><div class="selection-ops">
    ${operations.map(([action,symbol,title])=>`<button type="button" data-action="${action}" ${selected.size?'':'disabled'}>${icon(symbol)}${title}</button>`).join('')}</div>
    <button type="button" class="finish-selection" data-action="batch">完成</button></section>`;
}

function closePopup(restoreFocus = false) {
  if (!popupAnchor) return;
  popupAnchor.setAttribute('aria-expanded','false');
  if (restoreFocus) popupAnchor.focus({preventScroll:true});
  const menu=document.querySelector('.library-popup:not([inert])');
  if (menu) closeCollectionActions(menu);
  retireSurface(menu);
  popupAnchor = null;
}

function showPopup(anchor, label, body) {
  const wasOpen = popupAnchor === anchor && document.querySelector('.library-popup:not([inert])');
  closePopup();
  if (wasOpen) return;
  popupAnchor = anchor;
  anchor.setAttribute('aria-expanded','true');
  const owner=anchor.closest('.modal,.room-panel,.library-drawer') || document.getElementById('menu-root');
  const menu=document.createElement('div');
  menu.className='menu library-popup';
  menu.popover='manual';
  menu.setAttribute('role','menu');
  menu.setAttribute('aria-label',label);
  menu.innerHTML=body;
  owner.append(menu);
  menu.showPopover();
  positionPopup(menu,anchor);
  const current=menu.querySelector('[aria-checked="true"]') || menu.querySelector('button');
  if (current.offsetTop+current.offsetHeight>menu.clientHeight) menu.scrollTop=current.offsetTop-menu.clientHeight/2;
  current.focus({preventScroll:true});
}

function positionPopup(menu,anchor) {
  menu.style.maxHeight='';
  const rect = anchor.getBoundingClientRect();
  const viewport=window.visualViewport;
  const top=viewport?.offsetTop||0, bottom=top+(viewport?.height||innerHeight);
  const below=bottom-rect.bottom-16, above=rect.top-top-16;
  const opensUp = menu.offsetHeight > below && above > below;
  menu.style.maxHeight = Math.max(44, opensUp ? above : below)+'px';
  menu.style.left = Math.max(8, Math.min(innerWidth-menu.offsetWidth-8,rect.right-menu.offsetWidth))+'px';
  menu.style.top = (opensUp ? rect.top-menu.offsetHeight-6 : rect.bottom+6)+'px';
  const originX=Math.max(8,Math.min(menu.offsetWidth-8,rect.left+rect.width/2-parseFloat(menu.style.left)));
  menu.style.transformOrigin=originX+'px '+(opensUp?'bottom':'top');
}

function showLibraryMenu(anchor) {
  const kind=anchor.dataset.libraryMenu;
  const folder=kind==='folder', field=kind==='field';
  const collection=folder || ['import-folder','move-folder'].includes(anchor.id);
  function otherRows() {
    const options=field?fieldOptions(anchor.id):Object.entries(sortOptions);
    return options.map(([key,title])=>menuOption(key,title,field?anchor.value:sort)).join('');
  }
  const body=collection?collectionRows(anchor):otherRows();
  showPopup(anchor,field?anchor.dataset.label:folder?'分类':'排序',body);
}

function menuOption(key,title,value) {
  return `<button type="button" role="menuitemradio" aria-checked="${value===key}" data-option="${esc(key)}" title="${esc(title)}"><span>${esc(title)}</span>${key===value?icon('check'):''}</button>`;
}

function collectionRows(anchor) {
  const value=anchor.dataset.libraryMenu==='folder'?folderFilter:anchor.value;
  const rows=folders.map(name=>`<div class="collection-entry">
    <div class="collection-row">${menuOption(name,name,value)}
    <button type="button" class="menu-row-action collection-more" role="menuitem" data-folder-more aria-haspopup="menu" aria-expanded="false"
      aria-label="${esc(name+'的更多操作')}" title="更多操作">${icon('more')}</button></div></div>`);
  return `<div class="collection-options">${menuOption('','全部分类',value)}${rows.join('')}<hr>
    <div class="collection-footer"><button type="button" role="menuitem" data-edit-folder="">${icon('plus')}新建分类</button></div></div>`;
}

function closeCollectionActions(menu, restoreFocus=false) {
  const actions=menu.querySelector('.collection-actions');
  if (!actions) return;
  const more=actions.parentElement.querySelector('[data-folder-more]');
  if (restoreFocus) more.focus({preventScroll:true});
  more.setAttribute('aria-expanded','false');
  actions.remove();
}

function toggleCollectionActions(button) {
  const menu=button.closest('.library-popup');
  const wasOpen=button.getAttribute('aria-expanded')==='true';
  closeCollectionActions(menu);
  if (wasOpen) return;
  menu.querySelector('.collection-editor')?.dispatchEvent(new Event('cancel'));
  const entry=button.closest('.collection-entry');
  const name=entry.querySelector('[data-option]').dataset.option;
  const actions=document.createElement('div');
  actions.className='collection-actions';
  actions.popover='manual';
  actions.setAttribute('role','menu');
  actions.setAttribute('aria-label',name+'的操作');
  actions.innerHTML=`<button type="button" role="menuitem" data-edit-folder="${esc(name)}">${icon('edit')}重命名</button>
    ${popupAnchor.id!=='move-folder'?`<button type="button" role="menuitem" class="destructive" data-remove-folder="${esc(name)}">${icon('trash')}删除</button>`:''}`;
  entry.append(actions);
  button.setAttribute('aria-expanded','true');
  actions.showPopover();
  positionPopup(actions,button);
  actions.querySelector('button').focus({preventScroll:true});
}

function editCollection(button) {
  const menu=button.closest('.library-popup');
  const previous=button.dataset.editFolder;
  const row=button.closest('.collection-entry,.collection-footer');
  closeCollectionActions(menu);
  const editor=document.createElement('form');
  editor.className='collection-editor';
  editor.innerHTML=`<div class="collection-edit-row">
    <input type="text" aria-label="分类名称" placeholder="分类名称" maxlength="80" autocapitalize="none" autocorrect="off" enterkeyhint="done">
    <button type="submit" class="menu-row-action" aria-label="保存分类名称" title="保存">${icon('check')}</button>
    <button type="button" class="menu-row-action" aria-label="取消编辑" title="取消">${icon('close')}</button></div>
    <small id="collection-feedback" role="status" hidden></small>`;
  const input=editor.querySelector('input');
  const save=editor.querySelector('[type=submit]');
  const feedback=editor.querySelector('small');
  input.value=previous;
  function validate() {
    const name=input.value.trim();
    const duplicate=name!==previous && folders.includes(name);
    save.disabled=!name || duplicate;
    feedback.hidden=!duplicate;
    feedback.textContent=duplicate?'这个分类名称已存在':'';
    input.setAttribute('aria-invalid',String(duplicate));
    return !save.disabled;
  }
  function finish(focusName) {
    menu.innerHTML=collectionRows(popupAnchor);
    positionPopup(menu,popupAnchor);
    const focusOn=focusName
      ? [...menu.querySelectorAll('[data-option]')].find(el=>el.dataset.option===focusName)
      : menu.querySelector('[data-edit-folder]');
    focusOn?.focus({preventScroll:true});
  }
  menu.querySelector('.collection-editor')?.dispatchEvent(new Event('cancel'));
  row.replaceWith(editor);
  editor.addEventListener('cancel',()=>editor.replaceWith(row));
  editor.querySelector('[type=button]').onclick=event=>{event.stopPropagation();finish(previous)};
  input.oninput=()=>{validate();positionPopup(menu,popupAnchor)};
  input.setAttribute('aria-describedby','collection-feedback');
  editor.onsubmit=event=>{
    event.preventDefault();
    if (!validate()) return;
    const name=input.value.trim();
    const shelf=popupAnchor.dataset.libraryMenu==='folder';
    if (previous) {
      folders[folders.indexOf(previous)]=name;
      books.forEach(book=>{if(book.folder===previous) book.folder=name});
      if (folder===previous) folder=name;
      if (folderFilter===previous) folderFilter=name;
    } else {
      folders.push(name);
      if (shelf) {folder=folderFilter=name;filter='all';selected.clear()}
    }
    if (!shelf && (!previous || popupAnchor.value===previous)) setFieldValue(popupAnchor,name,name);
    const url=new URL(location.href);
    if(folderFilter) url.searchParams.set('folder',folderFilter); else url.searchParams.delete('folder');
    history.replaceState(null,'',url);
    document.querySelector('.studio-main').innerHTML=libraryContents();
    if (shelf) {
      popupAnchor=document.querySelector('[data-library-menu="folder"]');
      popupAnchor.setAttribute('aria-expanded','true');
    }
    finish(name);
  };
  validate();
  positionPopup(menu,popupAnchor);
  input.focus({preventScroll:true});
  input.select();
}

function setFieldValue(trigger,value,title) {
  trigger.value=value;
  trigger.title=title;
  trigger.querySelector('span').textContent=title;
  trigger.setAttribute('aria-label',trigger.dataset.label+'，'+title);
  trigger.dispatchEvent(new Event('input',{bubbles:true}));
  trigger.dispatchEvent(new Event('change',{bubbles:true}));
}

function collectionNotice(text) {
  return `<span class="collection-notice" title="${esc(text)}">${esc(text)}</span>`;
}

function removeCollection(name,destination) {
  const index=folders.indexOf(name);
  if (index<0) return;
  const members=books.filter(book=>book.folder===name);
  folders.splice(index,1);
  members.forEach(book=>{book.folder=''});
  const wasSelected=folderFilter===name;
  if (wasSelected) {folderFilter='';selected.clear()}
  const wasDestination=destination?.value===name;
  if (wasDestination) setFieldValue(destination,'','全部分类');
  function refreshFilter() {
    render();
    (destination || document.querySelector('[data-library-menu="folder"]')).focus({preventScroll:true});
  }
  refreshFilter();
  function undo() {
    if (!folders.includes(name)) folders.splice(index,0,name);
    members.forEach(book=>{if (!book.folder) book.folder=name});
    if (wasSelected && !folderFilter) folderFilter=name;
    if (wasDestination && !destination.value) setFieldValue(destination,name,name);
    refreshFilter();
  }
  const message=collectionNotice('已删除分类「'+name+'」');
  if (destination) {
    const notice=destination.closest('.import-workbench').querySelector('.collection-removal');
    notice.hidden=false;
    notice.innerHTML=message+'<button type="button" class="button">撤销</button>';
    notice.querySelector('button').onclick=()=>{notice.hidden=true;undo()};
  } else toast(message,undo);
}

function bookMenu(id, anchor) {
  const book = books.find(b=>b.id===id);
  const groups = [
    [['open','book','打开阅读']],
    [['rename','edit','重命名'],['move','moveBook','移动到分类'],['export','exportBook','导出原文件']],
    [['delete','trash','删除']]
  ];
  if (!book.pinned) groups[1].unshift(['pin','pin','置顶']);
  const body = groups.map(group=>group.map(([action,symbol,title])=>
    `<button role="menuitem" class="${action==='delete'?'destructive':''}" data-action="book-${action}" data-id="${id}">${icon(symbol)}${title}</button>`).join('')).join('<hr>');
  showPopup(anchor,book.title+' 的操作',body);
}

document.addEventListener('click', event => {
  const more=event.target.closest('[data-folder-more]');
  if (more) {event.stopPropagation();toggleCollectionActions(more);return}
  const parentMenu=event.target.closest('.library-popup');
  if (parentMenu && !event.target.closest('.collection-actions')) closeCollectionActions(parentMenu);
  const remove=event.target.closest('[data-remove-folder]');
  if (remove) {
    const destination=popupAnchor.id==='import-folder'?popupAnchor:null;
    closePopup();
    removeCollection(remove.dataset.removeFolder,destination);
    return;
  }
  const option = event.target.closest('[data-option]');
  const edit=event.target.closest('[data-edit-folder]');
  if (edit) {event.stopPropagation();editCollection(edit);return}
  if (!option || !popupAnchor) return;
  const kind = popupAnchor.dataset.libraryMenu;
  // On touch, keep the newly selected row available for its contextual action.
  const menu=option.closest('.library-popup');
  if (menu.querySelector('.collection-options') && option.dataset.option && option.getAttribute('aria-checked')==='false'
      && matchMedia('(hover:none), (pointer:coarse)').matches) {
    event.stopPropagation();
    const name=option.dataset.option;
    if (kind==='field') setFieldValue(popupAnchor,name,name);
    else {
      folderFilter=name;filter='all';selected.clear();
      const url=new URL(location.href);
      url.searchParams.set('folder',name);
      history.replaceState(null,'',url);
      document.querySelector('.studio-main').innerHTML=libraryContents();
      popupAnchor=document.querySelector('[data-library-menu="folder"]');
      popupAnchor.setAttribute('aria-expanded','true');
    }
    menu.innerHTML=collectionRows(popupAnchor);
    positionPopup(menu,popupAnchor);
    menu.querySelector('[aria-checked=true]').focus({preventScroll:true});
    return;
  }
  if (kind==='field') {
    const trigger=popupAnchor;
    const value=option.dataset.option, title=option.textContent.trim();
    closePopup(true);
    if (trigger.value===value) return;
    setFieldValue(trigger,value,title);
    return;
  }
  if (kind === 'folder') {
    folderFilter = option.dataset.option;
    filter = 'all';
    selected.clear();
  } else sort = option.dataset.option;
  closePopup();
  render();
  document.querySelector(`[data-library-menu="${kind}"]`).focus();
}, true);

document.addEventListener('keydown', event => {
  const menu = document.querySelector('.library-popup:not([inert])');
  if (!menu) {
    const trigger=event.target.closest('[data-library-menu]');
    if (trigger && ['ArrowDown','ArrowUp'].includes(event.key)) {
      event.preventDefault();event.stopImmediatePropagation();showLibraryMenu(trigger);
    }
    return;
  }
  const editor=event.target.closest('.collection-editor');
  if (editor) {
    if(event.isComposing || event.keyCode===229) {event.stopImmediatePropagation();return}
    if(event.key==='Escape') {event.preventDefault();editor.querySelector('[type=button]').click()}
    if(event.key==='Tab') {
      const controls=[...editor.querySelectorAll('input,button:enabled')];
      const index=controls.indexOf(document.activeElement);
      event.preventDefault();
      controls[(index+(event.shiftKey?-1:1)+controls.length)%controls.length].focus();
    }
    event.stopImmediatePropagation();
    return;
  }
  if (event.key==='Tab') {closePopup(true);return}
  if (!['Escape','ArrowDown','ArrowUp','Home','End','ArrowLeft','ArrowRight'].includes(event.key)) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  if (event.key==='Escape') {
    if (menu.querySelector('.collection-actions')) closeCollectionActions(menu,true); else closePopup(true);
    return;
  }
  const actions=menu.querySelector('.collection-actions');
  if (event.key==='ArrowLeft' && actions) {closeCollectionActions(menu,true);return}
  const more=event.target.closest('.collection-row')?.querySelector('[data-folder-more]');
  if (event.key==='ArrowRight' && more && !actions) {toggleCollectionActions(more);return}
  const items = [...(actions || menu).querySelectorAll('button:enabled:not([data-folder-more])')].filter(button=>button.getClientRects().length);
  const index = items.indexOf(document.activeElement);
  if (event.key==='Home') items[0].focus();
  if (event.key==='End') items.at(-1).focus();
  if (event.key==='ArrowDown') items[(index+1)%items.length].focus();
  if (event.key==='ArrowUp') items[(index+items.length-1)%items.length].focus();
}, true);
function repositionEditor() {
  const editor=document.querySelector('.library-popup:not([inert]) .collection-editor');
  if (!editor || !popupAnchor) return false;
  positionPopup(editor.closest('.library-popup'),popupAnchor);
  return true;
}
window.visualViewport?.addEventListener('resize',repositionEditor);
window.addEventListener('resize',()=>{if (!repositionEditor()) closePopup()});
window.addEventListener('scroll', event => {
  if (event.target.matches?.('.library-popup')) closeCollectionActions(event.target,true);
  if (popupAnchor && !event.target.closest?.('.library-popup') && !repositionEditor()) closePopup();
}, true);

function emptyLibrary() {
  let title='书库里还没有书', description='可以导入 EPUB、PDF 或 Markdown。';
  let action='import', label='导入书籍', symbol='library';
  if (query.trim()) {
    title='没有找到匹配的书籍';
    description=folderFilter?'已在「'+folderFilter+'」中搜索书名和作者。':'试试其他书名或作者姓名。';
    action='close-search'; label='清除搜索'; symbol='search';
  } else if (folderFilter) {
    title='「'+folderFilter+'」里还没有书';symbol='folder';
  }
  return `<section class="empty library-empty"><span class="empty-symbol">${icon(symbol)}</span><h2${folderFilter?' class="collection-empty-title" title="'+esc(title)+'"':''}>${esc(title)}</h2>
    <p${query.trim()&&folderFilter?' class="collection-empty-title" title="'+esc(description)+'"':''}>${esc(description)}</p><button class="button" data-action="${action}">${label}</button></section>`;
}

// Reuse the title button so row clicks follow the same reading and selection rules.
document.addEventListener('click',event=>{
  const row=event.target.closest('.list-view tbody tr');
  if (!row || event.target.closest('button,input,a,label') || !getSelection().isCollapsed) return;
  row.querySelector('.title-cell [data-open]')?.click();
});

function searchAccessory() {
  return btn('close','清除搜索','close-search')+'<kbd>'+platformModifier+' K</kbd>';
}

let librarySearchTimer;
document.addEventListener('compositionstart',event=>{
  if (event.target.id==='global-query') clearTimeout(librarySearchTimer);
});
function refreshLibrarySearch(value) {
  clearTimeout(librarySearchTimer);
  query=value;
  const input=document.getElementById('global-query');
  function apply() {
    // A full library render already applied the current query.
    if (!input.isConnected) return;
    selected.clear();
    document.querySelector('.studio-main').innerHTML=libraryContents();
    const url=new URL(location.href);
    if (value) url.searchParams.set('q',value);
    else url.searchParams.delete('q');
    history.replaceState(null,'',url);
    closePopup();
  }
  if (value) librarySearchTimer=setTimeout(apply,200);
  else apply();
}

let shelfPage = 0, wallLimit = 24, shelfKey = '';
function pagedShelf(list) {
  const key = JSON.stringify([view, batch, query, folderFilter, sort]);
  if (key !== shelfKey) { shelfKey = key; shelfPage = 0; wallLimit = 24; }
  const pages = Math.ceil(list.length / 24);
  shelfPage = Math.min(shelfPage, pages - 1);
  if (view === 'grid') {
    const wall = spatialShelf(list.slice(0, wallLimit));
    if (wallLimit >= list.length) return wall;
    requestAnimationFrame(() => {
      const marker = document.querySelector('[data-wall-more]');
      if (!marker) return;
      const observer = new IntersectionObserver(entries => {
        if (!marker.isConnected) { observer.disconnect(); return; }
        if (entries[0].isIntersecting) { observer.disconnect(); wallLimit += 24; render(); }
      });
      observer.observe(marker);
    });
    return wall.replace('<footer class="reading-dock"', '<div data-wall-more></div><footer class="reading-dock"');
  }
  const table = bookList(list.slice(shelfPage * 24, (shelfPage + 1) * 24));
  if (pages <= 1) return table;
  return table + `<nav class="library-pagination" aria-label="藏书分页"><button class="tool-trigger" data-page-step="-1" ${shelfPage ? '' : 'disabled'}>上一页</button><span>${shelfPage + 1} / ${pages}</span><button class="tool-trigger" data-page-step="1" ${shelfPage + 1 === pages ? 'disabled' : ''}>下一页</button></nav>`;
}
document.addEventListener('click', event => {
  const step = event.target.closest('[data-page-step]');
  if (step) { shelfPage += Number(step.dataset.pageStep); render(); }
});
