// Dropzone handler
(function () {
    window.addEventListener('dragover', (e) => e.preventDefault(), false);
    window.addEventListener('drop', (e) => e.preventDefault(), false);

    function attachDropzone(el) {
        const input = el.querySelector('input[type="file"]') || (el.tagName === 'INPUT' ? el : null);
        if (!input) return;

        ['dragenter', 'dragover'].forEach((evt) => {
            el.addEventListener(evt, (e) => {
                e.preventDefault();
                e.stopPropagation();
                el.classList.add('dropzone-active');
            });
        });

        ['dragleave', 'drop'].forEach((evt) => {
            el.addEventListener(evt, (e) => {
                e.preventDefault();
                e.stopPropagation();
                el.classList.remove('dropzone-active');
            });
        });

        el.addEventListener('drop', (e) => {
            if (e.dataTransfer && e.dataTransfer.files.length) {
                input.files = e.dataTransfer.files;
                input.dispatchEvent(new Event('change', { bubbles: true }));
            }
        });
    }

    document.querySelectorAll('.dropzone, [data-dropzone]').forEach(attachDropzone);
})();

// Modal controller
function setupModal(modalId, openBtnId, closeXId) {
    const modal = document.getElementById(modalId);
    const openBtn = document.getElementById(openBtnId);
    const closeX = document.getElementById(closeXId);

    function openModal() {
        modal.classList.add('is-open');
        closeX.focus();
    }

    function closeModal() {
        modal.classList.remove('is-open');
        openBtn.focus();
    }

    openBtn.addEventListener('click', openModal);
    closeX.addEventListener('click', closeModal);

    modal.addEventListener('click', (e) => {
        if (e.target === modal) closeModal();
    });

    window.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && modal.classList.contains('is-open')) {
            closeModal();
        }
    });
}

setupModal('setModal', 'settingsBtn', 'setClose');
setupModal('privModal', 'privacyBtn', 'privClose');

// Settings
const STORE_KEY = 'settings';
const defaults = {
    theme: 'system',
    hideJunk: true,
    searchScope: 'current',
    density: 'default'
};

let settings = { ...defaults };

function loadSettings() {
    try {
        const raw = localStorage.getItem(STORE_KEY);
        if (raw) {
            const parsed = JSON.parse(raw);
            settings = { ...defaults, ...parsed };
        } else {
            const oldTheme = localStorage.getItem('theme');
            if (oldTheme === 'light' || oldTheme === 'dark') {
                settings.theme = oldTheme;
            }
        }
    } catch (e) {
        settings = { ...defaults };
    }
}


function saveSettings() {
    try {
        localStorage.setItem(STORE_KEY, JSON.stringify(settings));
    } catch (e) { }
}

// State
let zipData = {};
let root = null;
let zipName = '';
let path = [];
let history = [];
let histIdx = -1;
let sortKey = 'name';
let sortDir = 1; // 1 = asc, -1 = desc
let query = '';

const zipInput = document.getElementById('zipInput');
const clearBtn = document.getElementById('clearBtn');
const btnBack = document.getElementById('btnBack');
const btnForward = document.getElementById('btnForward');
const btnUp = document.getElementById('btnUp');
const addrBar = document.getElementById('addr');
const searchInput = document.getElementById('search');
const listEl = document.getElementById('list');
const tbody = document.getElementById('tbody');
const itemsEl = document.getElementById('items');
const sizeEl = document.getElementById('size');
const countEl = document.getElementById('count');

function isOsJunkPath(raw) {
    const parts = raw.split('/').filter(Boolean);
    return parts.some((part) => {
        const lower = part.toLowerCase();
        return (
            part === '__MACOSX' ||
            lower === '.ds_store' ||
            lower === 'thumbs.db' ||
            lower === 'desktop.ini' ||
            part.startsWith('._')
        );
    });
}

function formatSize(bytes) {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function getExtension(name) {
    const idx = name.lastIndexOf('.');
    return idx > 0 ? name.slice(idx + 1).toLowerCase() : '';
}

function getFileType(name) {
    const ext = getExtension(name);
    if (!ext) return 'File';
    const map = {
        png: 'PNG Image', jpg: 'JPEG Image', jpeg: 'JPEG Image', gif: 'GIF Image',
        webp: 'WebP Image', svg: 'SVG Image', ico: 'Icon',
        pdf: 'PDF Document', txt: 'Text Document', md: 'Markdown File',
        doc: 'Word Document', docx: 'Word Document', xls: 'Excel Sheet',
        xlsx: 'Excel Sheet', csv: 'CSV File', pptx: 'PowerPoint',
        html: 'HTML File', htm: 'HTML File', css: 'CSS Stylesheet',
        js: 'JavaScript', ts: 'TypeScript', json: 'JSON File',
        xml: 'XML File', py: 'Python Script', cpp: 'C++ Source',
        c: 'C Source', h: 'Header File', sh: 'Shell Script',
        zip: 'ZIP Archive', gz: 'GZIP Archive', tar: 'TAR Archive',
        mp3: 'MP3 Audio', wav: 'WAV Audio', mp4: 'MP4 Video', mov: 'MOV Video'
    };
    return map[ext] || `${ext.toUpperCase()} File`;
}

function getFileIcon(name) {
    const ext = getExtension(name);
    if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'ico', 'bmp'].includes(ext)) return 'bi-file-earmark-image';
    if (['pdf'].includes(ext)) return 'bi-file-earmark-pdf';
    if (['zip', 'rar', '7z', 'tar', 'gz'].includes(ext)) return 'bi-file-earmark-zip';
    if (['html', 'htm', 'css', 'js', 'ts', 'json', 'xml', 'py', 'cpp', 'c', 'h', 'java', 'go', 'rs', 'sh', 'yml', 'yaml'].includes(ext)) return 'bi-file-earmark-code';
    if (['txt', 'md', 'log', 'ini', 'cfg'].includes(ext)) return 'bi-file-earmark-text';
    if (['csv', 'xls', 'xlsx'].includes(ext)) return 'bi-file-earmark-spreadsheet';
    if (['mp3', 'wav', 'ogg', 'flac'].includes(ext)) return 'bi-file-earmark-music';
    if (['mp4', 'mov', 'mkv', 'webm'].includes(ext)) return 'bi-file-earmark-play';
    return 'bi-file-earmark';
}

function setTableMessage(msg, isError = false) {
    tbody.innerHTML = '';
    const tr = document.createElement('tr');
    tr.className = 'status-row';
    const td = document.createElement('td');
    td.colSpan = 4;
    td.className = isError ? 'error-state' : 'empty-state';
    td.textContent = msg;
    tr.appendChild(td);
    tbody.appendChild(tr);
}

function buildZipTree(unzipped) {
    const tree = { folders: new Map(), files: [] };

    Object.keys(unzipped).forEach((raw) => {
        if (settings.hideJunk && isOsJunkPath(raw)) return;

        const isDir = raw.endsWith('/');
        const parts = raw.split('/').filter(Boolean);
        if (parts.length === 0) return;

        let cur = tree;
        const dirs = isDir ? parts : parts.slice(0, -1);

        dirs.forEach((dir) => {
            if (!cur.folders.has(dir)) {
                cur.folders.set(dir, { folders: new Map(), files: [] });
            }
            cur = cur.folders.get(dir);
        });

        if (!isDir) {
            cur.files.push({
                name: parts[parts.length - 1],
                fullPath: raw,
                size: unzipped[raw].length,
                type: getFileType(parts[parts.length - 1])
            });
        }
    });

    return tree;
}

function getNodeAtPath(parts) {
    let node = root;
    for (const part of parts) {
        if (!node || !node.folders.has(part)) return null;
        node = node.folders.get(part);
    }
    return node;
}

function getFolderStats(node) {
    let files = node.files.length;
    let bytes = node.files.reduce((sum, f) => sum + f.size, 0);
    node.folders.forEach((child) => {
        const s = getFolderStats(child);
        files += s.files;
        bytes += s.bytes;
    });
    return { files, bytes };
}

function collectArchiveMatches(node, q, parts = [], out = { folders: [], files: [] }) {
    node.folders.forEach((child, name) => {
        const next = [...parts, name];
        if (name.toLowerCase().includes(q)) {
            const stats = getFolderStats(child);
            out.folders.push({
                name,
                type: 'File folder',
                size: stats.bytes,
                fileCount: stats.files,
                navPath: next,
                parentLabel: parts.length ? parts.join('/') : '/'
            });
        }
        collectArchiveMatches(child, q, next, out);
    });

    node.files.forEach((file) => {
        if (file.name.toLowerCase().includes(q) || file.fullPath.toLowerCase().includes(q)) {
            out.files.push({
                ...file,
                parentLabel: parts.length ? parts.join('/') : '/'
            });
        }
    });

    return out;
}

function downloadBytes(data, name) {
    const url = URL.createObjectURL(new Blob([data], { type: 'application/octet-stream' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function extractSingleZipEntry(fullPath) {
    const data = zipData[fullPath];
    if (data) downloadBytes(data, fullPath.split('/').pop());
}

function updateNavButtons() {
    btnBack.disabled = histIdx <= 0;
    btnForward.disabled = histIdx < 0 || histIdx >= history.length - 1;
    btnUp.disabled = !root || path.length === 0;
    clearBtn.disabled = !root;
}

function updateSortIndicators() {
    ['name', 'type', 'size'].forEach((key) => {
        const el = document.getElementById(`sort-${key}`);
        if (!el) return;
        el.textContent = sortKey === key ? (sortDir === 1 ? '▲' : '▼') : '';
    });
}

function updateTotalFileCount() {
    if (!root) {
        countEl.textContent = '0 files';
        return;
    }
    const stats = getFolderStats(root);
    countEl.textContent = `${stats.files} ${stats.files === 1 ? 'file' : 'files'}`;
}

function renderBreadcrumbs() {
    addrBar.innerHTML = '';
    if (!root) {
        const span = document.createElement('span');
        span.className = 'crumb-placeholder';
        span.textContent = 'No archive loaded';
        addrBar.appendChild(span);
        return;
    }

    const segs = [
        { label: zipName, path: [], isRoot: true },
        ...path.map((name, idx) => ({
            label: name,
            path: path.slice(0, idx + 1),
            isRoot: false
        }))
    ];

    segs.forEach((seg, idx) => {
        if (idx > 0) {
            const sep = document.createElement('i');
            sep.className = 'bi bi-chevron-right crumb-sep';
            sep.setAttribute('aria-hidden', 'true');
            addrBar.appendChild(sep);
        }

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'crumb-btn' + (idx === segs.length - 1 ? ' is-current' : '');

        if (seg.isRoot) {
            const icon = document.createElement('i');
            icon.className = 'bi bi-file-earmark-zip';
            icon.setAttribute('aria-hidden', 'true');
            btn.appendChild(icon);
        }

        const text = document.createElement('span');
        text.textContent = seg.label;
        btn.appendChild(text);

        btn.addEventListener('click', () => {
            if (idx !== segs.length - 1) navigateTo(seg.path);
        });

        addrBar.appendChild(btn);
    });

    addrBar.scrollLeft = addrBar.scrollWidth;
}

function renderCurrentDirectory() {
    updateNavButtons();
    updateSortIndicators();
    renderBreadcrumbs();

    if (!root) {
        setTableMessage('No archive loaded.');
        itemsEl.textContent = '0 items';
        sizeEl.textContent = '';
        return;
    }

    const q = query.trim().toLowerCase();
    const isGlobal = q && settings.searchScope === 'archive';

    let folders = [];
    let files = [];

    if (isGlobal) {
        const matches = collectArchiveMatches(root, q);
        folders = matches.folders;
        files = matches.files;
    } else {
        const node = getNodeAtPath(path);
        if (!node) {
            setTableMessage('Folder not found.', true);
            return;
        }

        folders = Array.from(node.folders.entries()).map(([name, child]) => {
            const stats = getFolderStats(child);
            return {
                name,
                type: 'File folder',
                size: stats.bytes,
                fileCount: stats.files,
                navPath: [...path, name],
                parentLabel: ''
            };
        });

        files = node.files.map((f) => ({ ...f, parentLabel: '' }));

        if (q) {
            folders = folders.filter((f) => f.name.toLowerCase().includes(q));
            files = files.filter((f) => f.name.toLowerCase().includes(q));
        }
    }

    const compare = (a, b) => {
        if (sortKey === 'size') return (a.size - b.size) * sortDir;
        if (sortKey === 'type') return a.type.localeCompare(b.type) * sortDir || a.name.localeCompare(b.name);
        return a.name.localeCompare(b.name) * sortDir;
    };

    folders.sort(compare);
    files.sort(compare);

    const total = folders.length + files.length;
    const bytes = files.reduce((sum, f) => sum + f.size, 0);

    itemsEl.textContent = `${total} ${total === 1 ? 'item' : 'items'}` +
        (q
            ? ` matching "${query.trim()}"${isGlobal ? ' across archive' : ''}`
            : '');
    sizeEl.textContent = files.length > 0 ? formatSize(bytes) : '';

    if (total === 0) {
        setTableMessage(
            q
                ? (isGlobal ? 'No matching items in this archive.' : 'No matching items in this folder.')
                : 'This folder is empty.'
        );
        return;
    }

    tbody.innerHTML = '';

    // Render folders
    folders.forEach((folder) => {
        const tr = document.createElement('tr');
        tr.className = 'explorer-row folder-row';

        const nameTd = document.createElement('td');
        const nameWrap = document.createElement('div');
        nameWrap.className = 'item-name';

        const icon = document.createElement('i');
        icon.className = 'bi bi-folder-fill item-icon is-folder';
        icon.setAttribute('aria-hidden', 'true');

        const textWrap = document.createElement('div');
        textWrap.className = 'item-text';

        const label = document.createElement('span');
        label.className = 'item-label';
        label.title = folder.navPath.join('/');
        label.textContent = folder.name;
        textWrap.appendChild(label);

        if (isGlobal && folder.parentLabel) {
            const sub = document.createElement('span');
            sub.className = 'item-subpath';
            sub.textContent = folder.parentLabel;
            textWrap.appendChild(sub);
        }

        nameWrap.appendChild(icon);
        nameWrap.appendChild(textWrap);
        nameTd.appendChild(nameWrap);

        const typeTd = document.createElement('td');
        typeTd.className = 'col-type muted-cell';
        typeTd.textContent = folder.type;

        const sizeTd = document.createElement('td');
        sizeTd.className = 'col-size mono-cell';
        sizeTd.textContent = `${folder.fileCount} ${folder.fileCount === 1 ? 'file' : 'files'}`;

        const actionTd = document.createElement('td');
        actionTd.className = 'col-action';

        tr.appendChild(nameTd);
        tr.appendChild(typeTd);
        tr.appendChild(sizeTd);
        tr.appendChild(actionTd);

        tr.addEventListener('click', () => navigateTo(folder.navPath));
        tbody.appendChild(tr);
    });

    // Render files
    files.forEach((file) => {
        const tr = document.createElement('tr');
        tr.className = 'explorer-row';

        const nameTd = document.createElement('td');
        const nameWrap = document.createElement('div');
        nameWrap.className = 'item-name';

        const icon = document.createElement('i');
        icon.className = `bi ${getFileIcon(file.name)} item-icon`;
        icon.setAttribute('aria-hidden', 'true');

        const textWrap = document.createElement('div');
        textWrap.className = 'item-text';

        const label = document.createElement('span');
        label.className = 'item-label';
        label.title = file.fullPath;
        label.textContent = file.name;
        textWrap.appendChild(label);

        if (isGlobal && file.parentLabel) {
            const sub = document.createElement('span');
            sub.className = 'item-subpath';
            sub.textContent = file.parentLabel;
            textWrap.appendChild(sub);
        }

        nameWrap.appendChild(icon);
        nameWrap.appendChild(textWrap);
        nameTd.appendChild(nameWrap);

        const typeTd = document.createElement('td');
        typeTd.className = 'col-type muted-cell';
        typeTd.textContent = file.type;

        const sizeTd = document.createElement('td');
        sizeTd.className = 'col-size mono-cell';
        sizeTd.textContent = formatSize(file.size);

        const actionTd = document.createElement('td');
        actionTd.className = 'col-action';

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn-download';
        btn.title = `Download ${file.name}`;
        btn.setAttribute('aria-label', `Download ${file.name}`);

        const dlIcon = document.createElement('i');
        dlIcon.className = 'bi bi-download';
        dlIcon.setAttribute('aria-hidden', 'true');
        btn.appendChild(dlIcon);

        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            extractSingleZipEntry(file.fullPath);
        });

        actionTd.appendChild(btn);

        tr.appendChild(nameTd);
        tr.appendChild(typeTd);
        tr.appendChild(sizeTd);
        tr.appendChild(actionTd);
        tbody.appendChild(tr);
    });
}

function navigateTo(next, push = true) {
    path = [...next];
    if (push) {
        history = history.slice(0, histIdx + 1);
        history.push([...path]);
        histIdx = history.length - 1;
    }
    query = '';
    searchInput.value = '';
    listEl.scrollTop = 0;
    renderCurrentDirectory();
}

function clearZipUpload() {
    zipData = {};
    root = null;
    zipName = '';
    path = [];
    history = [];
    histIdx = -1;
    query = '';
    searchInput.value = '';
    searchInput.disabled = true;
    listEl.scrollTop = 0;

    zipInput.value = '';
    document.getElementById('zipMeta').textContent = 'Drop a .zip file here';
    document.getElementById('zipSub').textContent = 'or click to browse';
    updateTotalFileCount();
    renderCurrentDirectory();
}

function rebuildTreeForActiveArchive() {
    if (!zipName || Object.keys(zipData).length === 0) return;
    root = buildZipTree(zipData);
    updateTotalFileCount();

    // If the current directory was filtered out (e.g. __MACOSX), fall back to root
    if (!getNodeAtPath(path)) {
        path = [];
        history = [[]];
        histIdx = 0;
    }
    renderCurrentDirectory();
}

async function inspectZipArchive(file) {
    if (!file) return;
    const metaEl = document.getElementById('zipMeta');
    const subEl = document.getElementById('zipSub');

    try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        fflate.unzip(bytes, (err, unzipped) => {
            if (err) {
                root = null;
                zipName = '';
                searchInput.disabled = true;
                metaEl.textContent = file.name;
                subEl.textContent = 'Invalid or unsupported ZIP';
                updateTotalFileCount();
                renderBreadcrumbs();
                updateNavButtons();
                setTableMessage('Failed to read ZIP archive.', true);
                itemsEl.textContent = '0 items';
                sizeEl.textContent = '';
                return;
            }

            zipData = unzipped;
            zipName = file.name;
            root = buildZipTree(unzipped);
            history = [];
            histIdx = -1;
            searchInput.disabled = false;

            metaEl.textContent = file.name;
            subEl.textContent = 'Drop another file to replace';
            updateTotalFileCount();

            navigateTo([], true);
        });
    } catch (e) {
        root = null;
        zipName = '';
        searchInput.disabled = true;
        metaEl.textContent = file.name;
        subEl.textContent = 'Read error';
        updateTotalFileCount();
        renderBreadcrumbs();
        updateNavButtons();
        setTableMessage('Could not read file.', true);
        itemsEl.textContent = '0 items';
        sizeEl.textContent = '';
    }
}

// Event bindings
zipInput.addEventListener('change', (e) => inspectZipArchive(e.target.files[0]));
clearBtn.addEventListener('click', clearZipUpload);

btnBack.addEventListener('click', () => {
    if (histIdx > 0) {
        histIdx--;
        navigateTo(history[histIdx], false);
    }
});

btnForward.addEventListener('click', () => {
    if (histIdx < history.length - 1) {
        histIdx++;
        navigateTo(history[histIdx], false);
    }
});

btnUp.addEventListener('click', () => {
    if (path.length > 0) {
        navigateTo(path.slice(0, -1));
    }
});

searchInput.addEventListener('input', (e) => {
    query = e.target.value;
    renderCurrentDirectory();
});

document.querySelectorAll('.explorer-table thead th.sortable').forEach((th) => {
    th.addEventListener('click', () => {
        const key = th.dataset.sort;
        if (sortKey === key) {
            sortDir *= -1;
        } else {
            sortKey = key;
            sortDir = 1;
        }
        renderCurrentDirectory();
    });
});

// Settings UI bindings
(function () {
    loadSettings();

    const themeBtns = document.querySelectorAll('[data-theme-value]');
    const junkBox = document.getElementById('optJunk');
    const searchBox = document.getElementById('optSearch');
    const compactBox = document.getElementById('optCompact');


    function applyTheme(mode) {
        settings.theme = mode;
        if (mode === 'light' || mode === 'dark') {
            document.documentElement.setAttribute('data-theme', mode);
        } else {
            document.documentElement.removeAttribute('data-theme');
        }
        themeBtns.forEach((btn) => {
            const active = btn.dataset.themeValue === mode;
            btn.classList.toggle('is-active', active);
            btn.setAttribute('aria-pressed', String(active));
        });
        saveSettings();
    }

    function applySearchScope(scope) {
        settings.searchScope = scope;
        searchInput.placeholder = scope === 'archive' ? 'Search files...' : 'Search files...';
        searchBox.checked = scope === 'archive';
        saveSettings();
        if (root && query.trim()) {
            renderCurrentDirectory();
        }
    }

    function applyDensity(density) {
        settings.density = density;
        if (density === 'compact') {
            document.documentElement.setAttribute('data-density', 'compact');
        } else {
            document.documentElement.removeAttribute('data-density');
        }
        compactBox.checked = density === 'compact';
        saveSettings();
    }

    applyTheme(settings.theme);
    applySearchScope(settings.searchScope);
    applyDensity(settings.density);
    junkBox.checked = settings.hideJunk;

    themeBtns.forEach((btn) => {
        btn.addEventListener('click', () => applyTheme(btn.dataset.themeValue));
    });

    junkBox.addEventListener('change', () => {
        settings.hideJunk = junkBox.checked;
        saveSettings();
        rebuildTreeForActiveArchive();
    });

    searchBox.addEventListener('change', () => {
        applySearchScope(searchBox.checked ? 'archive' : 'current');
    });

    compactBox.addEventListener('change', () => {
        applyDensity(compactBox.checked ? 'compact' : 'default');
    });
})();
