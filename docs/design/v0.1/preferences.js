let updatePreview = new URLSearchParams(location.search).get('update');
let updateDismissed = false;

function updateBanner() {
  if (!updatePreview || updatePreview === 'failed' || updateDismissed || readingOpen || libraryPanel) return '';
  return `<div class="update-banner"><strong role="status">hearthread 0.2.0 可用</strong><button class="pref-action" data-action="view-update">查看更新</button><button class="pref-action" data-action="later-update">稍后</button></div>`;
}

const updateActions = {
  'view-update': () => { settingTab = 'about'; openPanel('settings'); },
  'later-update': () => { updateDismissed = true; render(); },
  'download-update': () => {
    updatePreview = 'downloading';
    render();
    setTimeout(() => { updatePreview = 'ready'; render(); }, 800);
  },
  'install-update': () => { updatePreview = ''; render(); },
  'retry-update': () => { updatePreview = ''; render(); },
};

function previewUpdateRow(button) {
  if (!updatePreview) return settingRow('应用更新', '已是最新版', '');
  if (updatePreview === 'failed') return settingRow('应用更新', '无法检查更新', button('retry-update', '重试'));
  const status = { available: '', downloading: '正在下载…', ready: '已准备好安装' };
  const action = { available: button('download-update', '下载更新'), ready: button('install-update', '安装并重启') };
  return '<div class="update-release">' + settingRow('hearthread 0.2.0 可用', status[updatePreview] || '', action[updatePreview] || '') + '<div class="update-notes"><h2>阅读体验</h2><ul><li>调整字号后，再次打开书籍会回到上次阅读的段落。</li><li>在单页与双页之间切换时保留当前页。</li></ul></div></div>';
}
const preferenceIcons={appearance:'sun',reading:'book',language:'language',storage:'storage',shortcuts:'keyboard',about:'info'};
function preferencesContent() {
  const button=(action,label)=>`<button class="pref-action" data-action="${action}">${label}</button>`;
  const group=(heading,body)=>`<section class="pref-group">${heading?`<h3>${heading}</h3>`:''}<div class="pref-rows">${body}</div></section>`;
  if (settingTab==='appearance') return `<div class="appearance-preview" aria-label="当前主题的图书页面预览"><div class="mini-window"><div class="mini-rail">${icon('library')}</div><div class="mini-library"><strong>我的图书</strong><div class="mini-shelf">${books.slice(0,3).map(b=>`<div>${cover(b)}</div>`).join('')}</div></div></div></div>
    <div class="paper-choices" role="group" aria-label="图书页面外观">${paperChoices(shellTheme,'theme')}</div>`;
  if (settingTab==='reading') return `<article class="type-specimen" style="--reading-face:${readerFonts()};--reader-size:${fontSize}px;--reader-leading:${leading}"><small>排版预览</small><p>清晨的湖面映着树影。<br>沿着岸边，再读一页。</p><p lang="en">Morning light on the water.<br>I turn another page.</p></article>
    ${group('正文',fontControls())}${group('',settingRow(sampleFontImported?'Sora':'自定义字体','OTF、TTF、WOFF2',button('custom-font',sampleFontImported?'更换字体':'导入字体')))}`;
  if (settingTab==='language') return group('显示语言',settingRow('界面语言','',fieldMenu('locale','界面语言','简体中文')));
  if (settingTab==='storage') return group('此设备',settingRow('图书存储位置','<span class="library-path"><span>/Users/</span><span>reader/</span><span>Library/</span><span>Application Support/</span><span>app.hearthread.reader/</span><span>library</span></span>',button('library-location','查看位置')))+group('备份与恢复',settingRow('导出全部图书','原始文件与阅读记录',button('export-library','导出备份'))+settingRow('从备份恢复','',button('restore-library','选择备份')));
  if (settingTab==='shortcuts') {
    const mod=/Mac|iPhone|iPad/.test(navigator.platform)?'⌘':'Ctrl';
    return group('键盘操作',[['搜索图书',mod+' K'],['导入书籍',mod+' O'],['书内搜索',mod+' F'],['翻页','← / →'],['关闭面板','Esc']].map(([name,key])=>settingRow(name,'',`<button class="key" data-shortcut="${name}">${key}</button>`)).join(''));
  }
  return `<div class="product-signature"><svg viewBox="0 0 40 40" aria-hidden="true"><path d="M5 4 15 10V19L25 13V4L35 10V36L25 30V21L15 27V36L5 30Z"/></svg><strong>hearthread</strong><small>交互设计预览 · v0.1</small></div>`+
    group('',previewUpdateRow(button))+group('',settingRow('开源项目与字体','',button('licenses','查看许可')));
}
function showLicenseDialog() {
  const text=['project-licenses','font-licenses'].map(id=>document.getElementById(id).textContent).join('\n\n');
  modal('开源许可',`<div class="dialog-content"><pre>${esc(text)}</pre></div>`,'','library-dialog license-dialog');
}
function settings() {
  return `<div class="preferences"><header class="preferences-title"><h1>设置</h1></header><div class="preferences-grid">
    <nav class="preferences-nav" aria-label="设置分类">${Object.entries(settingNames).map(([id,name])=>`<button type="button" data-setting="${id}" aria-current="${settingTab===id?'page':'false'}">${icon(preferenceIcons[id])}${name}</button>`).join('')}</nav>
    <section class="preferences-detail">${preferenceDetail()}</section></div></div>`;
}
function preferenceDetail() {
  const title=settingNames[settingTab];
  return `<h2>${title}</h2><div class="mobile-preference">${fieldMenu('preference-section','设置分类',settingTab,preferenceIcons[settingTab])}</div>
    ${preferencesContent()}`;
}
function selectPreference(id) {
  if (id===settingTab || !Object.hasOwn(settingNames,id)) return;
  settingTab=id;
  const detail=document.querySelector('.preferences-detail');
  detail.innerHTML=preferenceDetail();
  const nav=document.querySelector('.preferences-nav');
  for (const item of nav.querySelectorAll('button')) item.setAttribute('aria-current',item.dataset.setting===id?'page':'false');
  const control=nav.offsetWidth?nav.querySelector('[aria-current="page"]'):detail.querySelector('#preference-section');
  control.focus({preventScroll:true});
  detail.closest('.library-drawer').scrollTop=0;
}
document.addEventListener('change',event=>{
  if (event.target.id==='preference-section') selectPreference(event.target.value);
});
document.addEventListener('keydown',event=>{
  if (!event.target.matches('.preferences-nav button')) return;
  const items=[...event.target.parentElement.children];
  const index=items.indexOf(event.target);
  const position={ArrowDown:(index+1)%items.length,ArrowUp:(index+items.length-1)%items.length,Home:0,End:items.length-1}[event.key];
  if (position===undefined) return;
  event.preventDefault();
  selectPreference(items[position].dataset.setting);
});
