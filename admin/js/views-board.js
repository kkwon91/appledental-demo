/* 관리자 — 게시판형 화면과 기록 화면(2026-12-15)
   게시판형 = 목록 표 → 게시물 보기(항목 | 값) → [수정] 글쓰기. 주소: #/메뉴 · #/메뉴/번호 · #/메뉴/번호/edit · #/메뉴/new
   - 팝업(popup): 저장하면 홈페이지에 바로 반영(서버 live 값 → 홈페이지 js/05-admin-bridge.js 가 구석의 작은 카드로 그린다)
   - 홍보 링크(promo): 관리자끼리만 나누는 값. 링크별 상담 신청 수 = 신청에 남은 utm 값이 링크와 같은 건(값이 없으면 세지 않는다)
   - 알림 설정(notify): 담당자 알림 받는 곳(서버 siteInfo, 가려서) · 신청자 접수 확인 문구(문자 발송은 서버에 아직 없다)
   - 변경 기록(changes): 서버 변경 기록(auditList) 한 화면
   - AI 검색 성과표(aeo): 관측마다 출처가 다르므로 따로 보인다. 잴 수 없는 칸은 '미측정' — 숫자를 지어내지 않는다 */
(function () {
  'use strict';
  var w = window;
  var d = document;
  var AA = w.AA;
  var esc = AA.esc;
  var icon = AA.icon;
  var DEMO = !!(w.AA_OPS && w.AA_OPS.demo);

  function uid(p) { return p + Date.now().toString(36) + Math.random().toString(36).slice(2, 5); }
  function today() { return AA.kst().ymd; }
  function nowIso() { return new Date().toISOString(); }
  function kv(rows) {
    return '<dl class="ad-dl ad-kv">' + rows.filter(Boolean).map(function (r) { return '<div><dt>' + esc(r[0]) + '</dt><dd>' + r[1] + '</dd></div>'; }).join('') + '</dl>';
  }
  function sel(id, opts, cur, attrs) {
    return '<select class="ad-select" id="' + esc(id) + '"' + (attrs || '') + '>' + opts.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (o[0] === cur ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select>';
  }
  function val(id) { var x = d.getElementById(id); return x ? String(x.value || '').trim() : ''; }
  function focusId(id) { var x = d.getElementById(id); if (x) x.focus(); }
  function copyText(text, done) {
    var ok = function () { AA.toast(done || '복사했습니다'); };
    if (w.navigator.clipboard && w.navigator.clipboard.writeText) { w.navigator.clipboard.writeText(text).then(ok, function () { fallback(); }); return; }
    fallback();
    function fallback() {
      var ta = d.createElement('textarea'); ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
      d.body.appendChild(ta); ta.select();
      try { d.execCommand('copy'); ok(); } catch (e) { AA.toast('복사하지 못했습니다. 주소를 길게 눌러 복사해 주세요'); }
      d.body.removeChild(ta);
    }
  }
  /** 게시판 목록 표. rows: [{ href, cells:[html…] }] — 첫 칸(번호) 다음 칸이 제목(눌러서 보기) */
  function boardTable(caption, cols, rows, empty) {
    return '<div class="ad-table-wrap"><table class="ad-table ad-table--cards ad-board"><caption class="ad-sr">' + esc(caption) + '</caption><thead><tr>' +
      cols.map(function (c, i) { return '<th' + (i === 0 ? ' class="ad-board__no"' : '') + '>' + esc(c) + '</th>'; }).join('') + '</tr></thead><tbody>' +
      (rows.length ? rows.map(function (r) {
        return '<tr class="no-check">' + r.cells.map(function (c, i) {
          if (i === 0) return '<td class="ad-board__no tnum" data-label="' + esc(cols[0]) + '">' + c + '</td>';
          if (i === 1) return '<td class="cell-head" data-label="' + esc(cols[1]) + '"><a class="ad-rowbtn" href="' + esc(r.href) + '">' + c + '</a></td>';
          return '<td data-label="' + esc(cols[i]) + '">' + c + '</td>';
        }).join('') + '</tr>';
      }).join('') : '<tr class="no-check"><td colspan="' + cols.length + '">' + empty + '</td></tr>') +
      '</tbody></table></div>';
  }
  function savebar(cancelHref, saveAct, msg) {
    return '<div class="ad-savebar"><p class="ad-savebar__msg">' + esc(msg || '') + '</p><a class="ad-btn ad-btn--line" href="' + esc(cancelHref) + '">취소</a><button class="ad-btn ad-btn--ink" type="button" data-act="' + esc(saveAct) + '">저장</button></div>';
  }
  /** 사이트 주소(지금 관리자가 열린 곳 기준) — https://…/appledental-demo/ */
  function siteRoot() {
    var base = String(w.location.pathname).replace(/admin\/(index\.html)?$/, '');
    return w.location.origin + (base || '/');
  }

  // ════════════════════════════════════════════════════════════════════════
  // 팝업
  // ════════════════════════════════════════════════════════════════════════
  var POP_MAX = 10;
  var KIND_NAME = { photo: '사진 배너', strip: '한 줄 띠' };
  var WHERE_NAME = { home: '홈에서만', all: '모든 쪽(상담 신청서·자가진단 쪽은 빼고)' };
  var POP_LINKS = [['', '링크 없음'], ['/consult/', '상담 신청'], ['/visit/', '진료시간·오시는 길'], ['/news/', '병원 소식'], ['/self-check/', '2분 자가진단'], ['/pricing/', '비급여 진료비'], ['/doctors/', '의료진'], ['ext', '다른 주소(https://)']];
  var pp = { work: null, id: null };
  function popDoc() { var v = AA.store.get(AA.KEYS.popup, null); return v && Array.isArray(v.items) ? v : { v: 1, items: [] }; }
  function popPut(doc) { doc.v = 1; doc.updatedAt = nowIso(); return AA.store.set(AA.KEYS.popup, doc); }
  function popFind(doc, id) { return doc.items.filter(function (x) { return x.id === id; })[0] || null; }
  function popState(x) {
    var t = today();
    if (x.on === false) return { k: 'off', t: '꺼짐', cls: 'spam' };
    if (x.start && t < x.start) return { k: 'wait', t: '시작 전', cls: 'contacted' };
    if (x.end && t > x.end) return { k: 'past', t: '기간이 끝나 안 보이는 중', cls: 'plain' };
    return { k: 'on', t: '보이는 중', cls: 'done' };
  }
  function popBadge(x) { var s = popState(x); return '<span class="ad-badge ad-badge--' + s.cls + '">' + (s.k === 'on' ? icon('check') : '') + esc(s.t) + '</span>'; }
  function popPeriod(x) { return (x.start ? AA.fmt.dot(x.start) : '저장한 날') + ' ~ ' + (x.end ? AA.fmt.dot(x.end) : '끌 때까지'); }
  function photos() { return ((AA.seed.home || {}).heroPhotos || []); }
  function imgSrc(src) { return /^https:\/\//.test(src) ? src : '../' + String(src || '').replace(/^\/+/, ''); }
  function linkText(x) {
    if (!x.link) return '없음';
    var l = POP_LINKS.filter(function (y) { return y[0] === x.link; })[0];
    return esc(x.linkLabel || '자세히 보기') + ' → ' + (l ? esc(l[1]) : esc(x.link));
  }
  function popCard(x, mobile) {
    var ims = x.kind === 'strip' ? [] : (x.images || []);
    var im = ims[0];
    return '<div class="ad-popcard' + (mobile ? ' is-m' : '') + (x.kind === 'strip' ? ' is-strip' : '') + '" aria-hidden="true">' +
      '<div class="ad-popcard__body">' + (im ? '<span class="ad-popcard__media"><img src="' + esc(imgSrc(im.src)) + '" alt=""></span>' : (x.kind === 'strip' ? '' : '<span class="ad-popcard__media ad-popcard__media--empty">사진</span>')) +
      '<span class="ad-popcard__txt"><span class="ad-popcard__t">' + esc(x.title || '제목') + '</span>' + (x.body && x.kind !== 'strip' ? '<span class="ad-popcard__s">' + esc(x.body) + '</span>' : '') +
      (x.link ? '<span class="ad-popcard__link">' + esc(x.linkLabel || '자세히 보기') + ' →</span>' : '') + '</span></div>' +
      '<div class="ad-popcard__bar"><span>오늘 하루 보지 않기</span>' + (ims.length > 1 ? '<span class="tnum">‹ 1 / ' + ims.length + ' ›</span>' : '') + '<b>닫기</b></div></div>';
  }
  function popPv(x) {
    return '<div class="ad-poppv"><div><p class="ad-pv-label">PC — 화면 오른쪽 아래</p><div class="ad-poppv__pc">' + popCard(x) + '</div></div>' +
      '<div><p class="ad-pv-label">휴대폰 — 아래 버튼 줄 바로 위</p><div class="ad-poppv__m">' + popCard(x, true) + '<span class="ad-poppv__bar"></span></div></div></div>';
  }
  function popList() {
    var doc = popDoc();
    var items = doc.items.slice().sort(function (a, b) { return String(b.createdAt).localeCompare(String(a.createdAt)); });
    var showing = items.filter(function (x) { return popState(x).k === 'on'; }).length;
    var n = items.length;
    return AA.head({ no: AA.no('popup'), eyebrow: '홈페이지 설정', title: '팝업',
      lead: '홈페이지 구석에 작게 뜨는 알림입니다. 휴진·새 진료 시작처럼 기간이 정해진 소식에 씁니다. 첫 화면을 가리는 큰 창은 띄우지 않습니다 — PC는 오른쪽 아래 낮은 카드, 휴대폰은 아래 버튼 줄 바로 위 낮은 카드로 뜨고, 방문자가 닫거나 ‘오늘 하루 보지 않기’를 누를 수 있습니다.',
      actions: '<a class="ad-btn ad-btn--ink ad-btn--sm" href="#/popup/new">' + icon('plus') + '새 팝업</a>' }) +
      AA.pubNote('popup') +
      '<p class="ad-note" style="margin:10px 0 14px"><span>' + icon('info') + '</span><span>모든 쪽 맨 위의 어두운 띠는 <a class="ad-linkbtn" href="#/notice">공지 띠배너</a>에서 고칩니다. 할인·이벤트처럼 환자를 끌어들이는 문구는 쓸 수 없습니다.</span></p>' +
      '<p class="ad-count">전체 ' + n + '건 · 지금 보이는 중 ' + showing + '건' + (n >= POP_MAX ? ' · 최대 ' + POP_MAX + '건까지 둘 수 있습니다' : '') + '</p>' +
      boardTable('팝업 목록', ['번호', '제목', '종류', '보일 곳', '노출 기간', '상태', '고친 때'], items.map(function (x, i) {
        return { href: '#/popup/' + x.id, cells: [String(n - i), esc(x.title || '(제목 없음)'), esc(KIND_NAME[x.kind] || ''), esc(x.where === 'all' ? '모든 쪽' : '홈'), '<span class="tnum nw">' + esc(popPeriod(x)) + '</span>', popBadge(x), '<span class="tnum nw">' + esc(AA.fmt.dt(x.updatedAt || x.createdAt)) + '</span>'] };
      }), AA.emptyHtml('등록한 팝업이 없습니다', '팝업이 없으면 홈페이지에는 아무것도 뜨지 않습니다(지금 화면 그대로).'));
  }
  function popView(id) {
    var doc = popDoc();
    var x = popFind(doc, id);
    if (!x) return AA.head({ no: AA.no('popup'), eyebrow: '팝업', title: '팝업을 찾을 수 없습니다', back: { href: '#/popup', label: '팝업 목록' } }) + AA.emptyHtml('지워졌거나 주소가 잘못되었습니다');
    var st = popState(x);
    var ims = x.kind === 'strip' ? [] : (x.images || []);
    return AA.head({ no: AA.no('popup'), eyebrow: '팝업 · ' + (KIND_NAME[x.kind] || ''), title: x.title || '(제목 없음)', back: { href: '#/popup', label: '팝업 목록' },
      actions: '<a class="ad-btn ad-btn--ink ad-btn--sm" href="#/popup/' + esc(x.id) + '/edit">' + icon('edit') + '수정</a>' +
        '<button class="ad-btn ad-btn--line ad-btn--sm" type="button" data-act="pp-toggle" data-id="' + esc(x.id) + '">' + (x.on === false ? '켜기' : '끄기') + '</button>' +
        '<button class="ad-btn ad-btn--line ad-btn--sm" type="button" data-act="pp-del" data-id="' + esc(x.id) + '">' + icon('trash') + '삭제</button>' }) +
      '<section class="ad-card ad-sec">' + kv([
        ['상태', popBadge(x) + (st.k === 'on' ? ' <span class="muted">홈페이지에 떠 있습니다(방문자가 닫은 경우는 빼고)</span>' : '')],
        ['종류', esc(KIND_NAME[x.kind] || '')],
        ['제목', esc(x.title || '')],
        x.kind !== 'strip' ? ['내용', x.body ? esc(x.body) : '<span class="muted">없음</span>'] : null,
        x.kind !== 'strip' ? ['사진', ims.length ? '<span class="ad-pop-thumbs">' + ims.map(function (im) { return '<span class="ad-pop-thumb"><img src="' + esc(imgSrc(im.src)) + '" alt=""><span>' + esc(im.alt || '') + '</span></span>'; }).join('') + '</span>' : '<span class="muted">없음</span>'] : null,
        ['누르면 갈 곳', linkText(x)],
        ['보일 곳', esc(WHERE_NAME[x.where] || WHERE_NAME.home)],
        ['노출 기간', '<span class="tnum">' + esc(popPeriod(x)) + '</span>'],
        ['만든 때', '<span class="tnum">' + esc(AA.fmt.dt(x.createdAt)) + '</span>'],
        ['고친 때', '<span class="tnum">' + esc(AA.fmt.dt(x.updatedAt || x.createdAt)) + '</span>'],
      ]) + '</section>' +
      '<section class="ad-card ad-sec"><h2 class="ad-card__title" style="margin-bottom:10px">홈페이지에서 보이는 모양</h2>' + popPv(x) + '</section>' +
      AA.provenance('popup');
  }
  function popBlank() { return { id: '', kind: 'photo', title: '', body: '', images: [], link: '', linkLabel: '', ext: '', on: true, start: today(), end: '', where: 'home' }; }
  function popEdit(id) {
    var doc = popDoc();
    var isNew = !id;
    if (pp.id !== (id || 'new') || !pp.work) {
      var src = isNew ? popBlank() : popFind(doc, id);
      if (!src) return popView(id);
      pp.work = AA.clone(src);
      if (pp.work.link && !POP_LINKS.some(function (l) { return l[0] === pp.work.link; })) { pp.work.ext = pp.work.link; pp.work.link = 'ext'; }
      pp.id = id || 'new';
    }
    var x = pp.work;
    var picked = (x.images || []).map(function (im) { return im.src; });
    var linkOpts = POP_LINKS;
    var pv = Object.assign({}, x, { link: x.link === 'ext' ? x.ext : x.link });
    return AA.head({ no: AA.no('popup'), eyebrow: '팝업', title: isNew ? '새 팝업' : '팝업 수정', back: { href: isNew ? '#/popup' : '#/popup/' + id, label: isNew ? '팝업 목록' : '팝업 보기' } }) +
      '<div class="ad-grid ad-grid--2"><section class="ad-card"><div class="ad-form">' +
      '<div class="ad-field"><span class="ad-field__label" id="pp-kind-l">종류</span><div class="ad-seg" role="group" aria-labelledby="pp-kind-l">' +
      ['photo', 'strip'].map(function (k) { return '<button class="ad-seg__b" type="button" data-act="pp-kind" data-k="' + k + '" aria-pressed="' + (x.kind === k) + '">' + esc(KIND_NAME[k]) + '</button>'; }).join('') + '</div>' +
      '<span class="ad-field__hint">' + (x.kind === 'strip' ? '사진 없이 글자 한 줄과 링크만 보입니다.' : '사진 1~3장과 짧은 글이 보입니다. 여러 장이면 방문자가 ‹ › 로 넘겨 봅니다.') + '</span></div>' +
      '<label class="ad-field"><span class="ad-field__label"><span>제목</span><span id="pp-title-n">' + AA.counter(AA.textLen(x.title), 1, 40) + '</span></span><input class="ad-input" id="pp-title" maxlength="40" value="' + esc(x.title) + '" data-input="pp-f" data-k="title" placeholder="예: 12월 25일(금) 휴진합니다"></label>' +
      (x.kind === 'strip' ? '' : '<label class="ad-field"><span class="ad-field__label"><span>내용 <small>선택</small></span><span id="pp-body-n">' + AA.counter(AA.textLen(x.body), 0, 80) + '</span></span><textarea class="ad-textarea" id="pp-body" rows="2" maxlength="80" data-input="pp-f" data-k="body" placeholder="예: 26일(토)부터 평소대로 진료합니다">' + esc(x.body) + '</textarea></label>') +
      (x.kind === 'strip' ? '' : '<div class="ad-field"><span class="ad-field__label">사진 <small>최대 3장 · 고른 순서대로</small></span>' +
        '<div class="ad-photos ad-photos--sm" role="group" aria-label="병원 사진에서 고르기">' + photos().map(function (p) {
          var i = picked.indexOf(p.file);
          return '<label class="ad-photo"><input type="checkbox" value="' + esc(p.file) + '"' + (i > -1 ? ' checked' : '') + (i < 0 && picked.length >= 3 ? ' disabled' : '') + ' data-change="pp-photo"><span class="ad-photo__img"><img src="../' + esc(p.file) + '" alt="" decoding="async"></span>' +
            (i > -1 ? '<span class="ad-photo__on">' + (i + 1) + '번째</span>' : '') + '<span class="ad-photo__cap">' + esc(p.caption || '') + '</span></label>';
        }).join('') + '</div>' +
        '<details class="ad-more"' + ((x.images || []).some(function (im) { return /^https:/.test(im.src); }) ? ' open' : '') + '><summary>다른 곳에 올린 사진 주소로 넣기</summary><div class="ad-form-row" style="margin-top:8px"><label class="ad-field"><span class="ad-field__label">사진 주소(https://)</span><input class="ad-input" id="pp-url" inputmode="url" placeholder="https://"></label>' +
        '<label class="ad-field"><span class="ad-field__label">사진 설명</span><input class="ad-input" id="pp-alt" maxlength="60" placeholder="예: 휴진 안내 포스터"></label></div><p style="margin-top:8px"><button class="ad-btn ad-btn--line ad-btn--sm" type="button" data-act="pp-url-add"' + (picked.length >= 3 ? ' disabled' : '') + '>사진 넣기</button></p>' +
        '<p class="ad-field__hint">글자가 많은 포스터 사진은 휴대폰 작은 칸에서 읽히지 않습니다. 중요한 말은 제목·내용에 글자로 적어 주세요.</p></details>' +
        ((x.images || []).length ? '<ol class="ad-pop-picked">' + x.images.map(function (im, i) {
          return '<li><span class="ad-pop-thumb"><img src="' + esc(imgSrc(im.src)) + '" alt=""></span><label class="ad-field"><span class="ad-field__label">' + (i + 1) + '번째 사진 설명</span><input class="ad-input ad-input--sm" maxlength="60" value="' + esc(im.alt || '') + '" data-input="pp-alt" data-i="' + i + '"></label>' +
            '<span class="ad-mini-btns"><button class="ad-ibtn" type="button" data-act="pp-img-move" data-i="' + i + '" data-dir="-1"' + (i ? '' : ' disabled') + ' aria-label="' + (i + 1) + '번째 사진 앞으로">' + icon('up') + '</button><button class="ad-ibtn" type="button" data-act="pp-img-del" data-i="' + i + '" aria-label="' + (i + 1) + '번째 사진 빼기">' + icon('x') + '</button></span></li>';
        }).join('') + '</ol>' : '') + '</div>') +
      '<div class="ad-form-row"><label class="ad-field"><span class="ad-field__label">누르면 갈 곳</span>' + sel('pp-link', linkOpts, x.link, ' data-change="pp-link"') + '</label>' +
      '<label class="ad-field"><span class="ad-field__label">링크 글자</span><input class="ad-input" id="pp-linklabel" maxlength="16" value="' + esc(x.linkLabel) + '" data-input="pp-f" data-k="linkLabel"' + (x.link ? '' : ' disabled') + ' placeholder="자세히 보기"></label></div>' +
      (x.link === 'ext' ? '<label class="ad-field"><span class="ad-field__label">주소(https://)</span><input class="ad-input" id="pp-ext" inputmode="url" value="' + esc(x.ext) + '" data-input="pp-f" data-k="ext" placeholder="https://"></label>' : '') +
      '<div class="ad-field"><span class="ad-field__label" id="pp-where-l">보일 곳</span><div class="ad-seg" role="group" aria-labelledby="pp-where-l">' +
      ['home', 'all'].map(function (k) { return '<button class="ad-seg__b" type="button" data-act="pp-where" data-k="' + k + '" aria-pressed="' + ((x.where || 'home') === k) + '">' + (k === 'home' ? '홈에서만' : '모든 쪽') + '</button>'; }).join('') + '</div>' +
      '<span class="ad-field__hint">모든 쪽으로 해도 상담 신청서와 자가진단 쪽에서는 띄우지 않습니다.</span></div>' +
      '<div class="ad-form-row"><label class="ad-field"><span class="ad-field__label">보이기 시작</span><input class="ad-input" type="date" id="pp-start" value="' + esc(x.start) + '" data-change="pp-date" data-k="start"></label>' +
      '<label class="ad-field"><span class="ad-field__label">보이기 끝 <small>비우면 끌 때까지</small></span><input class="ad-input" type="date" id="pp-end" value="' + esc(x.end) + '" data-change="pp-date" data-k="end"></label></div>' +
      AA.switchHtml({ id: 'pp-on', label: '저장하면 바로 보이기', checked: x.on !== false, change: 'pp-on' }) +
      '<div id="pp-rules">' + AA.rules.report(x.title + '\n' + x.body) + '</div>' +
      '</div></section>' +
      '<aside class="ad-card"><h2 class="ad-card__title" style="margin-bottom:10px">미리보기</h2><div id="pp-pv">' + popPv(pv) + '</div></aside></div>' +
      savebar(isNew ? '#/popup' : '#/popup/' + id, 'pp-save', '저장하면 홈페이지에 바로 반영됩니다(길어도 1분)');
  }
  function ppLive() {
    var x = pp.work; if (!x) return;
    var pv = d.getElementById('pp-pv'); if (pv) pv.innerHTML = popPv(Object.assign({}, x, { link: x.link === 'ext' ? x.ext : x.link }));
    var tn = d.getElementById('pp-title-n'); if (tn) tn.innerHTML = AA.counter(AA.textLen(x.title), 1, 40);
    var bn = d.getElementById('pp-body-n'); if (bn) bn.innerHTML = AA.counter(AA.textLen(x.body), 0, 80);
    var r = d.getElementById('pp-rules'); if (r) r.innerHTML = AA.rules.report(x.title + '\n' + x.body);
  }
  AA.views.popup = {
    render: function (r) {
      var p = String(r.param || '');
      if (p === 'new') return popEdit('');
      if (/\/edit$/.test(p)) return popEdit(p.replace(/\/edit$/, ''));
      pp.work = null; pp.id = null;
      return p ? popView(p) : popList();
    },
    on: {
      'pp-kind': function (el) { pp.work.kind = el.getAttribute('data-k'); AA.rerender(); },
      'pp-where': function (el) { pp.work.where = el.getAttribute('data-k'); AA.rerender(); },
      'pp-f': function (el) { pp.work[el.getAttribute('data-k')] = el.value; ppLive(); },
      'pp-alt': function (el) { var im = pp.work.images[+el.getAttribute('data-i')]; if (im) im.alt = el.value; },
      'pp-on': function (el) { pp.work.on = el.checked; },
      'pp-date': function (el) { pp.work[el.getAttribute('data-k')] = el.value; },
      'pp-link': function (el) {
        var x = pp.work; x.link = el.value;
        var l = POP_LINKS.filter(function (y) { return y[0] === el.value; })[0];
        if (!el.value) x.linkLabel = ''; else if (!x.linkLabel || POP_LINKS.some(function (y) { return y[1] === x.linkLabel; })) x.linkLabel = el.value === 'ext' ? '자세히 보기' : (l ? l[1] : '');
        AA.rerender();
      },
      'pp-photo': function (el) {
        var x = pp.work; x.images = x.images || [];
        if (el.checked) {
          if (x.images.length >= 3) { el.checked = false; AA.toast('사진은 3장까지 넣을 수 있습니다'); return; }
          var p = photos().filter(function (y) { return y.file === el.value; })[0] || {};
          x.images.push({ src: el.value, alt: p.alt || p.caption || '' });
        } else x.images = x.images.filter(function (im) { return im.src !== el.value; });
        AA.rerender();
      },
      'pp-url-add': function () {
        var u = val('pp-url'); var alt = val('pp-alt');
        if (!/^https:\/\/[^\s"'<>]+$/.test(u)) { AA.toast('https:// 로 시작하는 사진 주소를 넣어 주세요'); focusId('pp-url'); return; }
        if (!alt) { AA.toast('사진 설명을 적어 주세요(화면을 읽어 주는 프로그램이 읽습니다)'); focusId('pp-alt'); return; }
        var x = pp.work; x.images = x.images || [];
        if (x.images.length >= 3) { AA.toast('사진은 3장까지 넣을 수 있습니다'); return; }
        x.images.push({ src: u.slice(0, 500), alt: alt.slice(0, 60) });
        AA.rerender();
      },
      'pp-img-move': function (el) { var i = +el.getAttribute('data-i'); var a = pp.work.images; if (i < 1) return; a.splice(i - 1, 0, a.splice(i, 1)[0]); AA.rerender(); },
      'pp-img-del': function (el) { pp.work.images.splice(+el.getAttribute('data-i'), 1); AA.rerender(); },
      'pp-save': function () {
        var x = pp.work; if (!x) return;
        x.title = String(x.title || '').trim(); x.body = String(x.body || '').trim();
        if (!x.title) { AA.toast('제목을 적어 주세요'); focusId('pp-title'); return; }
        if (AA.textLen(x.title) > 40 || AA.textLen(x.body) > 80) { AA.toast('글자 수를 줄여 주세요'); return; }
        if (AA.rules.count(x.title + '\n' + x.body)) { AA.toast('금칙어를 고친 뒤 저장할 수 있습니다'); return; }
        if (x.kind === 'photo' && !(x.images || []).length) { AA.toast('사진을 1장 이상 골라 주세요'); return; }
        if (x.kind === 'photo' && x.images.some(function (im) { return !String(im.alt || '').trim(); })) { AA.toast('사진마다 설명을 적어 주세요'); return; }
        var link = x.link === 'ext' ? String(x.ext || '').trim() : x.link;
        if (x.link === 'ext' && !/^https:\/\/[^\s"'<>]+$/.test(link)) { AA.toast('https:// 로 시작하는 주소를 넣어 주세요'); focusId('pp-ext'); return; }
        if (x.start && x.end && x.end < x.start) { AA.toast('끝 날짜가 시작보다 늦어야 합니다'); focusId('pp-end'); return; }
        var doc = popDoc();
        var isNew = pp.id === 'new';
        if (isNew && doc.items.length >= POP_MAX) { AA.toast('팝업은 ' + POP_MAX + '건까지 둘 수 있습니다. 끝난 팝업을 지운 뒤 만들어 주세요'); return; }
        var t = nowIso();
        var rec = { id: isNew ? uid('p') : x.id, kind: x.kind === 'strip' ? 'strip' : 'photo', title: x.title.slice(0, 40), body: x.kind === 'strip' ? '' : x.body.slice(0, 80),
          images: x.kind === 'strip' ? [] : (x.images || []).slice(0, 3).map(function (im) { return { src: String(im.src), alt: String(im.alt || '').trim().slice(0, 60) }; }),
          link: link || '', linkLabel: link ? (String(x.linkLabel || '').trim() || '자세히 보기').slice(0, 16) : '', on: x.on !== false, start: x.start || '', end: x.end || '', where: x.where === 'all' ? 'all' : 'home',
          createdAt: isNew ? t : (x.createdAt || t), updatedAt: t };
        if (isNew) doc.items.unshift(rec);
        else doc.items = doc.items.map(function (y) { return y.id === rec.id ? rec : y; });
        if (popPut(doc)) { pp.work = null; pp.id = null; AA.toast('저장했습니다 — 홈페이지에 바로 반영됩니다'); AA.go('#/popup/' + rec.id); }
      },
      'pp-toggle': function (el) {
        var doc = popDoc(); var x = popFind(doc, el.getAttribute('data-id')); if (!x) return;
        x.on = x.on === false; x.updatedAt = nowIso();
        if (popPut(doc)) { AA.toast(x.on ? '팝업을 켰습니다' : '팝업을 껐습니다 — 홈페이지에서 바로 사라집니다'); AA.rerender(); }
      },
      'pp-del': function (el) {
        var id = el.getAttribute('data-id'); var doc = popDoc(); var x = popFind(doc, id); if (!x) return;
        AA.confirm({ title: '이 팝업을 삭제할까요?', msg: '‘' + x.title + '’ 팝업이 목록과 홈페이지에서 사라집니다. 되돌릴 수 없습니다. 잠시 내리려면 ‘끄기’를 쓰세요.', ok: '삭제', danger: true }).then(function (yes) {
          if (!yes) return;
          doc.items = doc.items.filter(function (y) { return y.id !== id; });
          if (popPut(doc)) { AA.toast('팝업을 삭제했습니다'); AA.go('#/popup'); }
        });
      },
    },
  };
  AA.badges.popup = function () { return 0; };

  // ════════════════════════════════════════════════════════════════════════
  // 홍보 링크(UTM)
  // ════════════════════════════════════════════════════════════════════════
  var CH = [
    { id: 'naver_blog', name: '네이버 블로그', s: 'naver_blog', m: 'blog' },
    { id: 'naver_place', name: '네이버 플레이스', s: 'naver_place', m: 'profile' },
    { id: 'instagram', name: '인스타그램', s: 'instagram', m: 'social' },
    { id: 'kakao', name: '카카오톡 채널', s: 'kakao', m: 'message' },
    { id: 'sms', name: '문자 메시지', s: 'sms', m: 'message' },
    { id: 'youtube', name: '유튜브', s: 'youtube', m: 'video' },
    { id: 'print', name: '전단·포스터(QR)', s: 'offline', m: 'qr' },
    { id: 'custom', name: '직접 입력', s: '', m: '' },
  ];
  var CODE = /^[a-z0-9][a-z0-9_.-]*$/;
  var pr = { work: null, id: null, copyFrom: null };
  function prDoc() { var v = AA.store.get(AA.KEYS.promo, null); return v && Array.isArray(v.links) ? v : { links: [] }; }
  function prPut(doc) { doc.updatedAt = nowIso(); return AA.store.set(AA.KEYS.promo, doc); }
  function prFind(doc, id) { return doc.links.filter(function (x) { return x.id === id; })[0] || null; }
  function prPages() {
    var L = (AA.seed && AA.seed.pageLabels) || {};
    return ['/', '/consult/', '/self-check/', '/visit/', '/doctors/', '/implant/', '/orthodontics/', '/prevention/', '/oral-medicine/', '/oral-surgery/', '/general/', '/pricing/', '/news/', '/answers/']
      .filter(function (p) { return p === '/' || L[p]; }).map(function (p) { return [p, p === '/' ? '홈' : AA.pageLabel(p)]; });
  }
  function chName(x) { var c = CH.filter(function (y) { return y.s === x.source && y.m === x.medium; })[0]; return c ? c.name : x.source; }
  function prUrl(x) {
    var q = [['utm_source', x.source], ['utm_medium', x.medium], ['utm_campaign', x.campaign], ['utm_content', x.content]].filter(function (p) { return p[1]; })
      .map(function (p) { return p[0] + '=' + encodeURIComponent(p[1]); }).join('&');
    return siteRoot() + String(x.page || '/').replace(/^\/+/, '') + (q ? '?' + q : '');
  }
  var low = function (s) { return String(s || '').trim().toLowerCase(); };
  function prMatch(x) {
    return AA.leads.all().filter(function (l) {
      var u = l.utm || {};
      if (l.status === 'spam' || !u.utm_source) return false;
      return low(u.utm_source) === low(x.source) && (!x.medium || low(u.utm_medium) === low(x.medium)) && low(u.utm_campaign) === low(x.campaign) && (!x.content || low(u.utm_content) === low(x.content));
    });
  }
  function prCount(x) {
    if (!AA.leads.loadedAt) return '<span class="muted">불러오는 중…</span>';
    var m = prMatch(x);
    var real = m.filter(function (l) { return !l.test; }).length;
    var test = m.length - real;
    return '<b class="tnum">' + real + '</b>건' + (test ? ' <span class="muted">· 시험 ' + test + '건</span>' : '');
  }
  function prName() { var k = AA.kst(); return '홍보링크_' + String(k.y).slice(2) + AA.pad(k.m) + AA.pad(k.d) + '_' + AA.pad(k.hh) + ':' + AA.pad(k.mm); }
  function prList() {
    var doc = prDoc();
    var links = doc.links.slice().sort(function (a, b) { return String(b.createdAt).localeCompare(String(a.createdAt)); });
    var n = links.length;
    return AA.head({ no: AA.no('promo'), eyebrow: '분석', title: '홍보 링크',
      lead: '블로그·인스타그램·카카오톡·전단 QR에 붙일 홈페이지 주소를 만듭니다. 주소 끝에 어디서 왔는지 표시(utm)가 붙어, 그 링크로 들어와 상담을 신청한 수를 여기서 셉니다.',
      actions: '<a class="ad-btn ad-btn--ink ad-btn--sm" href="#/promo/new">' + icon('plus') + '새 링크</a>' }) +
      '<p class="ad-note" style="margin-bottom:14px"><span>' + icon('info') + '</span><span>상담 신청 수는 신청서에 남은 표시가 링크와 같은 신청만 셉니다(스팸 제외). 표시 없이 들어온 신청은 어느 링크에도 넣지 않습니다. ' +
      (DEMO ? '지금 주소는 시안이라 여기서 들어온 신청은 ‘시험’으로 따로 셉니다. ' : '') + '소재(utm_content)는 2026년 12월 15일 이후 신청부터 남습니다.</span></p>' +
      '<p class="ad-count">링크 ' + n + '개</p>' +
      boardTable('홍보 링크 목록', ['번호', '이름', '채널', '들어갈 쪽', '캠페인 · 소재', '상담 신청', '만든 때'], links.map(function (x, i) {
        return { href: '#/promo/' + x.id, cells: [String(n - i), esc(x.name), esc(chName(x)), esc(x.page === '/' ? '홈' : AA.pageLabel(x.page)), '<code class="ad-code-in">' + esc(x.campaign || '—') + (x.content ? ' · ' + esc(x.content) : '') + '</code>', prCount(x), '<span class="tnum nw">' + esc(AA.fmt.dt(x.createdAt)) + '</span>'] };
      }), AA.emptyHtml('만든 홍보 링크가 없습니다', '‘새 링크’를 눌러 채널과 들어갈 쪽을 고르면 주소가 만들어집니다.'));
  }
  function prView(id) {
    var doc = prDoc(); var x = prFind(doc, id);
    if (!x) return AA.head({ no: AA.no('promo'), eyebrow: '홍보 링크', title: '링크를 찾을 수 없습니다', back: { href: '#/promo', label: '홍보 링크 목록' } }) + AA.emptyHtml('지워졌거나 주소가 잘못되었습니다');
    var url = prUrl(x);
    var m = AA.leads.loadedAt ? prMatch(x) : [];
    return AA.head({ no: AA.no('promo'), eyebrow: '홍보 링크 · ' + chName(x), title: x.name, back: { href: '#/promo', label: '홍보 링크 목록' },
      actions: '<button class="ad-btn ad-btn--ink ad-btn--sm" type="button" data-act="pr-copy" data-id="' + esc(x.id) + '">' + icon('copy') + '주소 복사</button>' +
        '<a class="ad-btn ad-btn--line ad-btn--sm" href="#/promo/new?from=' + esc(x.id) + '">' + icon('plus') + '같은 설정으로 새 링크</a>' +
        '<a class="ad-btn ad-btn--line ad-btn--sm" href="#/promo/' + esc(x.id) + '/edit">' + icon('edit') + '수정</a>' +
        '<button class="ad-btn ad-btn--line ad-btn--sm" type="button" data-act="pr-del" data-id="' + esc(x.id) + '">' + icon('trash') + '삭제</button>' }) +
      '<section class="ad-card ad-sec">' + kv([
        ['주소', '<span class="ad-urlbox"><code>' + esc(url) + '</code><button class="ad-btn ad-btn--line ad-btn--sm" type="button" data-act="pr-copy" data-id="' + esc(x.id) + '">' + icon('copy') + '복사</button></span>'],
        ['채널', esc(chName(x)) + ' <span class="muted">(utm_source=' + esc(x.source) + (x.medium ? ', utm_medium=' + esc(x.medium) : '') + ')</span>'],
        ['들어갈 쪽', AA.siteLink(x.page || '/', x.page === '/' ? '홈' : AA.pageLabel(x.page))],
        ['캠페인', x.campaign ? '<code class="ad-code-in">' + esc(x.campaign) + '</code>' : '<span class="muted">없음</span>'],
        ['소재', x.content ? '<code class="ad-code-in">' + esc(x.content) + '</code>' : '<span class="muted">없음</span>'],
        ['상담 신청', prCount(x)],
        ['만든 때', '<span class="tnum">' + esc(AA.fmt.dt(x.createdAt)) + '</span>' + (x.by ? ' · ' + esc(x.by) : '')],
      ]) + '</section>' +
      '<section class="ad-card ad-sec"><div class="ad-card__head"><div><h2 class="ad-card__title">이 링크로 들어온 상담 신청</h2><p class="ad-card__sub">신청서에 남은 표시가 이 링크와 같은 신청 · 누르면 신청을 엽니다</p></div></div>' +
      (m.length ? '<ul class="ad-mini-list">' + m.map(function (l) {
        return '<li><a class="ad-mini" href="#/leads/' + esc(l.id) + '"><span><span class="ad-mini__t">' + esc(l.name) + ' · ' + esc(l.subject || '분야 미선택') + (l.test ? ' <span class="ad-badge ad-badge--example">시험</span>' : '') + '</span><span class="ad-mini__s tnum">' + esc(AA.fmt.dt(l.createdAt)) + '</span></span><span>' + AA.statusBadge(l.status) + '</span></a></li>';
      }).join('') + '</ul>' : AA.emptyHtml(AA.leads.loadedAt ? '아직 이 링크로 들어온 신청이 없습니다' : '상담 신청을 불러오는 중입니다')) + '</section>';
  }
  function prBlank() { var c = CH[0]; return { id: '', name: prName(), ch: c.id, source: c.s, medium: c.m, page: '/', campaign: '', content: '' }; }
  function prEdit(id, fromId) {
    var doc = prDoc();
    var isNew = !id;
    var key = (id || 'new') + '|' + (fromId || '');
    if (pr.id !== key || !pr.work) {
      var src;
      if (isNew && fromId) { var f = prFind(doc, fromId); src = f ? Object.assign(AA.clone(f), { id: '', name: prName(), content: '' }) : prBlank(); }
      else src = isNew ? prBlank() : prFind(doc, id);
      if (!src) return prView(id);
      pr.work = AA.clone(src);
      var c = CH.filter(function (y) { return y.s === pr.work.source && y.m === pr.work.medium; })[0];
      pr.work.ch = c ? c.id : 'custom';
      pr.id = key;
    }
    var x = pr.work;
    var custom = x.ch === 'custom';
    return AA.head({ no: AA.no('promo'), eyebrow: '홍보 링크', title: isNew ? (fromId ? '같은 설정으로 새 링크' : '새 홍보 링크') : '홍보 링크 수정', back: { href: isNew ? '#/promo' : '#/promo/' + id, label: isNew ? '홍보 링크 목록' : '링크 보기' } }) +
      (fromId ? '<p class="ad-note" style="margin-bottom:14px"><span>' + icon('info') + '</span><span>채널·들어갈 쪽·캠페인을 그대로 가져왔습니다. 소재를 다르게 적으면 어느 글·사진이 신청을 더 받았는지 나눠 볼 수 있습니다.</span></p>' : '') +
      '<div class="ad-grid ad-grid--2"><section class="ad-card"><div class="ad-form">' +
      '<label class="ad-field"><span class="ad-field__label"><span>이름 <small>관리자에서만 보임</small></span><span id="pr-name-n">' + AA.counter(AA.textLen(x.name), 1, 20) + '</span></span><input class="ad-input" id="pr-name" maxlength="20" value="' + esc(x.name) + '" data-input="pr-f" data-k="name"></label>' +
      '<label class="ad-field"><span class="ad-field__label">채널</span>' + sel('pr-ch', CH.map(function (c) { return [c.id, c.name]; }), x.ch, ' data-change="pr-ch"') + '</label>' +
      '<div class="ad-form-row"><label class="ad-field"><span class="ad-field__label">utm_source</span><input class="ad-input" id="pr-source" maxlength="60" value="' + esc(x.source) + '" data-input="pr-f" data-k="source"' + (custom ? '' : ' readonly') + ' spellcheck="false" autocapitalize="off"></label>' +
      '<label class="ad-field"><span class="ad-field__label">utm_medium</span><input class="ad-input" id="pr-medium" maxlength="60" value="' + esc(x.medium) + '" data-input="pr-f" data-k="medium"' + (custom ? '' : ' readonly') + ' spellcheck="false" autocapitalize="off"></label></div>' +
      '<label class="ad-field"><span class="ad-field__label">들어갈 쪽</span>' + sel('pr-page', prPages(), x.page, ' data-change="pr-page"') + '</label>' +
      '<div class="ad-form-row"><label class="ad-field"><span class="ad-field__label">캠페인 <small>utm_campaign</small></span><input class="ad-input" id="pr-campaign" maxlength="60" value="' + esc(x.campaign) + '" data-input="pr-f" data-k="campaign" placeholder="예: winter_2026" spellcheck="false" autocapitalize="off"></label>' +
      '<label class="ad-field"><span class="ad-field__label">소재 <small>utm_content · 선택</small></span><input class="ad-input" id="pr-content" maxlength="60" value="' + esc(x.content) + '" data-input="pr-f" data-k="content" placeholder="예: post_1215" spellcheck="false" autocapitalize="off"></label></div>' +
      '<p class="ad-field__hint">영문 소문자·숫자·밑줄(_)·점(.)·하이픈(-)만 씁니다. 한글·띄어쓰기는 주소에서 깨집니다.</p>' +
      '</div></section>' +
      '<aside class="ad-card"><h2 class="ad-card__title" style="margin-bottom:10px">만들어질 주소</h2><p class="ad-urlbox"><code id="pr-url">' + esc(prUrl(x)) + '</code></p>' +
      '<p class="ad-field__hint" style="margin-top:8px">저장한 뒤 링크 보기 화면에서 [복사]를 누르면 됩니다. 주소를 줄여 주는 서비스를 쓰면 표시가 사라질 수 있으니 이 주소 그대로 붙여 주세요.</p></aside></div>' +
      savebar(isNew ? '#/promo' : '#/promo/' + id, 'pr-save', '');
  }
  function prLive() {
    var u = d.getElementById('pr-url'); if (u) u.textContent = prUrl(pr.work);
    var n = d.getElementById('pr-name-n'); if (n) n.innerHTML = AA.counter(AA.textLen(pr.work.name), 1, 20);
  }
  AA.views.promo = {
    render: function (r) {
      var p = String(r.param || '');
      if (p === 'new') return prEdit('', (r.query || {}).from || '');
      if (/\/edit$/.test(p)) return prEdit(p.replace(/\/edit$/, ''));
      pr.work = null; pr.id = null;
      return p ? prView(p) : prList();
    },
    on: {
      'pr-f': function (el) { var k = el.getAttribute('data-k'); pr.work[k] = k === 'name' ? el.value : el.value.trim().toLowerCase(); prLive(); },
      'pr-ch': function (el) { var c = CH.filter(function (y) { return y.id === el.value; })[0]; pr.work.ch = el.value; if (c && c.id !== 'custom') { pr.work.source = c.s; pr.work.medium = c.m; } AA.rerender(); },
      'pr-page': function (el) { pr.work.page = el.value; prLive(); },
      'pr-save': function () {
        var x = pr.work; if (!x) return;
        x.name = String(x.name || '').trim() || prName();
        if (AA.textLen(x.name) > 20) { AA.toast('이름은 20자까지 씁니다'); focusId('pr-name'); return; }
        var bad = [['source', 'utm_source', true], ['medium', 'utm_medium', false], ['campaign', '캠페인', false], ['content', '소재', false]].filter(function (f) {
          var v = String(x[f[0]] || '');
          return (f[2] && !v) || (v && (!CODE.test(v) || v.length > 60));
        })[0];
        if (bad) { AA.toast(bad[1] + '은(는) 영문 소문자·숫자·_ . - 로만 적어 주세요'); focusId('pr-' + bad[0]); return; }
        var doc = prDoc();
        var isNew = pr.id.indexOf('new|') === 0;
        if (isNew && doc.links.length >= 200) { AA.toast('링크는 200개까지 둘 수 있습니다'); return; }
        var rec = { id: isNew ? uid('u') : x.id, name: x.name.slice(0, 20), source: x.source, medium: x.medium || '', page: x.page || '/', campaign: x.campaign || '', content: x.content || '',
          createdAt: isNew ? nowIso() : (x.createdAt || nowIso()), by: isNew ? AA.who() : (x.by || AA.who()) };
        var dup = doc.links.filter(function (y) { return y.id !== rec.id && prUrl(y) === prUrl(rec); })[0];
        if (dup) { AA.toast('같은 주소의 링크(‘' + dup.name + '’)가 이미 있습니다. 소재를 다르게 적어 주세요'); focusId('pr-content'); return; }
        if (isNew) doc.links.unshift(rec); else doc.links = doc.links.map(function (y) { return y.id === rec.id ? rec : y; });
        if (prPut(doc)) { pr.work = null; pr.id = null; AA.toast('링크를 저장했습니다'); AA.go('#/promo/' + rec.id); }
      },
      'pr-copy': function (el) { var x = prFind(prDoc(), el.getAttribute('data-id')); if (x) copyText(prUrl(x), '주소를 복사했습니다'); },
      'pr-del': function (el) {
        var id = el.getAttribute('data-id'); var doc = prDoc(); var x = prFind(doc, id); if (!x) return;
        AA.confirm({ title: '이 링크를 삭제할까요?', msg: '‘' + x.name + '’을(를) 목록에서 지웁니다. 이미 붙여 둔 주소는 그대로 열리고, 신청에 남은 표시도 지워지지 않습니다.', ok: '삭제', danger: true }).then(function (yes) {
          if (!yes) return;
          doc.links = doc.links.filter(function (y) { return y.id !== id; });
          if (prPut(doc)) { AA.toast('링크를 삭제했습니다'); AA.go('#/promo'); }
        });
      },
    },
  };

  // ════════════════════════════════════════════════════════════════════════
  // 알림 설정
  // ════════════════════════════════════════════════════════════════════════
  var nt = { info: null, state: '', work: null };
  function ntLoad() {
    if (nt.state === 'loading' || nt.state === 'ok') return;
    nt.state = 'loading';
    AA.remote.admin('siteInfo').then(function (r) { nt.info = r; nt.state = 'ok'; }, function (e) {
      if (e && e.message === 'login') { if (AA.sessionExpired) AA.sessionExpired(); return; }
      nt.state = 'error';
    }).then(function () { if (AA.route && AA.route.name === 'notify') AA.rerender(); });
  }
  function ntDoc() { var v = AA.store.get(AA.KEYS.notify, null); return v && typeof v === 'object' ? v : {}; }
  function msgDefault() {
    var H = AA.seed.hospital || {};
    // 기본 문구는 단문(90바이트) 안에 들어가게 — 병원 번호는 보내는 번호로 보이므로 본문에서 뺀다
    return '[' + (H.nameShort || H.name || '병원') + '] #{이름}님, 상담 신청을 받았습니다. 확인 후 전화드리겠습니다.';
  }
  /** 문자 길이(바이트) — 한글 등 2바이트, 영문·숫자 1바이트(EUC-KR 기준). 변수는 보통 길이로 바꿔 센다 */
  function bytes(t) {
    var s = String(t || '').replace(/#\{이름\}/g, '홍길동').replace(/#\{접수시각\}/g, '12월 15일 14:30');
    var n = 0; for (var i = 0; i < s.length; i++) n += s.charCodeAt(i) > 127 ? 2 : 1;
    return n;
  }
  function slackText() {
    if (nt.state === 'error') return '<span class="muted">서버에서 불러오지 못했습니다</span>';
    if (!nt.info) return '<span class="muted">불러오는 중…</span>';
    return nt.info.alert && nt.info.alert.slack ? '슬랙 <code class="ad-code-in">' + esc(nt.info.alert.slack) + '</code> <span class="muted">(주소 끝 4자리만 보입니다)</span>' : '<span class="muted">설정 안 됨</span>';
  }
  function slackOn() { return !!(nt.info && nt.info.alert && nt.info.alert.slack); }
  function ntRows() {
    var doc = ntDoc();
    return [
      { id: 'staff', name: '새 상담 신청 알림', to: '병원 담당자', ch: slackText(), what: '새 신청이 왔다는 것·진료 분야·희망 연락 시간', on: nt.info ? (slackOn() ? '켜짐' : '꺼짐 — 받는 곳 없음') : '…', cls: slackOn() ? 'done' : 'spam' },
      { id: 'request', name: '홈페이지 반영 요청 알림', to: '운영 담당자', ch: slackText(), what: '반영을 기다리는 메뉴 이름과 남긴 말', on: nt.info ? (slackOn() ? '켜짐' : '꺼짐 — 받는 곳 없음') : '…', cls: slackOn() ? 'done' : 'spam' },
      { id: 'applicant', name: '신청자 접수 확인 문자', to: '상담을 신청한 분', ch: '문자(SMS·LMS)', what: (doc.applicantMsg ? '저장한 문구' : '기본 문구') + ' · ' + (bytes(doc.applicantMsg || msgDefault()) > 90 ? '장문' : '단문'), on: '보내지 않음 — 서버에 문자 발송이 아직 없습니다', cls: 'spam' },
    ];
  }
  function ntList() {
    ntLoad();
    var rows = ntRows();
    return AA.head({ no: AA.no('notify'), eyebrow: '고객', title: '알림 설정',
      lead: '새 상담 신청과 반영 요청이 들어왔을 때 누구에게 어떤 알림이 가는지 봅니다. 알림에는 신청한 분의 이름·연락처·문의 내용·자가진단 결과를 싣지 않습니다 — 자세한 내용은 이 관리자에서만 봅니다.' }) +
      boardTable('알림 목록', ['번호', '알림', '받는 사람', '보내는 곳', '담는 내용', '상태'], rows.map(function (x, i) {
        return { href: '#/notify/' + x.id, cells: [String(i + 1), esc(x.name), esc(x.to), x.ch, esc(x.what), '<span class="ad-badge ad-badge--' + x.cls + '">' + esc(x.on) + '</span>'] };
      }), '') +
      '<p class="ad-field__hint" style="margin-top:10px">받는 곳(슬랙 주소)을 바꾸거나 새로 넣으려면 운영 담당자에게 알려 주세요. 주소는 서버에만 두고 화면에는 끝 4자리만 보입니다.</p>';
  }
  function ntView(id) {
    ntLoad();
    var x = ntRows().filter(function (r) { return r.id === id; })[0];
    if (!x) return ntList();
    var doc = ntDoc();
    var head = AA.head({ no: AA.no('notify'), eyebrow: '알림 설정', title: x.name, back: { href: '#/notify', label: '알림 목록' },
      actions: id === 'applicant' ? '<a class="ad-btn ad-btn--ink ad-btn--sm" href="#/notify/applicant/edit">' + icon('edit') + '문구 수정</a>' : '' });
    var sample = id === 'staff' ? '[' + esc((nt.info && nt.info.name) || (AA.seed.hospital || {}).name || '') + '] 새 상담 신청 — 진료 상담<br>임플란트 · 평일 오후' : id === 'request' ? '[' + esc((nt.info && nt.info.name) || '') + '] 홈페이지 반영 요청 — 의료진 · 비급여 진료비<br>(남긴 말)' : '';
    if (id !== 'applicant') {
      return head + '<section class="ad-card ad-sec">' + kv([
        ['받는 사람', esc(x.to)], ['보내는 곳', x.ch], ['상태', '<span class="ad-badge ad-badge--' + x.cls + '">' + esc(x.on) + '</span>'],
        ['담는 내용', esc(x.what)], ['알림 모양', '<span class="ad-quote ad-quote--sm">' + sample + '</span>'],
        ['싣지 않는 것', '신청한 분의 이름·연락처·문의 내용·자가진단 결과'],
        ['시험 발송', '<span class="muted">' + (slackOn() ? '시험 발송은 운영 담당자가 서버에서 합니다' : '받는 곳이 없어 보낼 수 없습니다') + '</span>'],
      ]) + '</section>';
    }
    var msg = doc.applicantMsg || msgDefault();
    var b = bytes(msg);
    return head + '<section class="ad-card ad-sec">' + kv([
      ['받는 사람', '상담을 신청한 분(신청서에 적은 번호)'], ['보내는 곳', '문자(SMS·LMS)'],
      ['상태', '<span class="ad-badge ad-badge--spam">보내지 않음</span> <span class="muted">서버에 문자 발송 기능이 아직 없습니다. 문구만 미리 정해 둡니다.</span>'],
      ['문구', '<span class="ad-quote ad-quote--sm">' + esc(msg) + '</span>' + (doc.applicantMsg ? '' : ' <span class="ad-badge ad-badge--plain">기본 문구</span>')],
      ['길이', '<span class="tnum">' + b + '바이트</span> · ' + (b > 90 ? '<b>장문(LMS) 요금</b> — 90바이트를 넘었습니다' : '단문(SMS) — 90바이트 안') + ' <span class="muted">(한글 2바이트, 영문·숫자 1바이트. 이름은 세 글자로 쳐서 셉니다)</span>'],
      ['시험 발송', '<span class="muted">문자 발송이 연결되면 열립니다</span>'],
      ['발송 기록', '<span class="muted">문자 발송이 연결되면 여기에 쌓입니다</span>'],
    ]) + '</section>' + AA.provenance('notify');
  }
  function ntEdit() {
    var doc = ntDoc();
    if (nt.work == null) nt.work = doc.applicantMsg || msgDefault();
    var b = bytes(nt.work);
    return AA.head({ no: AA.no('notify'), eyebrow: '알림 설정', title: '신청자 접수 확인 문구', back: { href: '#/notify/applicant', label: '알림 보기' } }) +
      '<div class="ad-grid ad-grid--2"><section class="ad-card"><div class="ad-form">' +
      '<label class="ad-field"><span class="ad-field__label"><span>문구</span><span id="nt-bytes">' + bytesHtml(b) + '</span></span><textarea class="ad-textarea" id="nt-msg" rows="4" maxlength="400" data-input="nt-msg">' + esc(nt.work) + '</textarea></label>' +
      '<div class="ad-field"><span class="ad-field__label">넣을 수 있는 말</span><div class="ad-chips">' + ['#{이름}', '#{접수시각}'].map(function (v) { return '<button class="ad-chip" type="button" data-act="nt-var" data-v="' + esc(v) + '">' + esc(v) + '</button>'; }).join('') + '</div>' +
      '<span class="ad-field__hint">#{이름}은 신청서에 적은 이름(20자까지), #{접수시각}은 ‘12월 15일 14:30’ 꼴로 바뀝니다. 진료 분야·문의 내용 같은 건강 정보는 문자에 넣지 않습니다.</span></div>' +
      '<div id="nt-rules">' + AA.rules.report(nt.work) + '</div>' +
      '</div></section><aside class="ad-card"><h2 class="ad-card__title" style="margin-bottom:10px">받는 분 화면</h2><p class="ad-sms" id="nt-pv">' + esc(ntPreview(nt.work)) + '</p></aside></div>' +
      '<div class="ad-savebar"><p class="ad-savebar__msg">문자 발송이 연결되기 전까지는 보내지 않습니다</p><button class="ad-btn ad-btn--ghost ad-btn--sm" type="button" data-act="nt-default">' + icon('undo') + '기본 문구로</button><a class="ad-btn ad-btn--line" href="#/notify/applicant">취소</a><button class="ad-btn ad-btn--ink" type="button" data-act="nt-save">저장</button></div>';
  }
  function bytesHtml(b) { return '<span class="ad-counter' + (b > 90 ? ' is-over' : ' is-ok') + '">' + b + '바이트 · ' + (b > 90 ? '장문(LMS) 요금' : '단문(SMS)') + '</span>'; }
  function ntPreview(t) { return String(t || '').replace(/#\{이름\}/g, '홍길동').replace(/#\{접수시각\}/g, '12월 15일 14:30'); }
  function ntLive() {
    var b = d.getElementById('nt-bytes'); if (b) b.innerHTML = bytesHtml(bytes(nt.work));
    var p = d.getElementById('nt-pv'); if (p) p.textContent = ntPreview(nt.work);
    var r = d.getElementById('nt-rules'); if (r) r.innerHTML = AA.rules.report(nt.work);
  }
  AA.views.notify = {
    render: function (r) {
      var p = String(r.param || '');
      if (p === 'applicant/edit') return ntEdit();
      nt.work = null;
      return p ? ntView(p) : ntList();
    },
    on: {
      'nt-msg': function (el) { nt.work = el.value; ntLive(); },
      'nt-var': function (el) {
        var ta = d.getElementById('nt-msg'); if (!ta) return;
        var v = el.getAttribute('data-v'); var a = ta.selectionStart || ta.value.length; var b = ta.selectionEnd || a;
        ta.value = ta.value.slice(0, a) + v + ta.value.slice(b); nt.work = ta.value; ta.focus(); ta.setSelectionRange(a + v.length, a + v.length); ntLive();
      },
      'nt-default': function () { nt.work = msgDefault(); AA.rerender(); },
      'nt-save': function () {
        var t = String(nt.work || '').trim();
        if (!t) { AA.toast('문구를 적어 주세요'); focusId('nt-msg'); return; }
        if (AA.rules.count(t)) { AA.toast('금칙어를 고친 뒤 저장할 수 있습니다'); return; }
        var doc = ntDoc();
        doc.applicantMsg = t === msgDefault() ? '' : t.slice(0, 400);
        doc.updatedAt = nowIso();
        if (AA.store.set(AA.KEYS.notify, doc)) { nt.work = null; AA.toast('문구를 저장했습니다'); AA.go('#/notify/applicant'); }
      },
    },
  };

  // ════════════════════════════════════════════════════════════════════════
  // 변경 기록
  // ════════════════════════════════════════════════════════════════════════
  var ch = { rows: null, more: false, state: '', kind: '', who: '' };
  var ACT = {
    login: function () { return '로그인'; },
    cfgSet: function (a) { var p = String(a.note || '').split(' '); return (AA.sync.label[p[0]] || p[0]) + (p[1] === '되돌림' ? ' · 원래대로 되돌림' : ' · 저장'); },
    cfgRequest: function (a) { return '홈페이지 반영 요청 · ' + String(a.note || '').split(',').map(function (k) { return AA.sync.label[k] || k; }).join(', '); },
    published: function (a) { return '홈페이지에 반영됨 · ' + String(a.note || '').split(',').map(function (k) { return AA.sync.label[k] || k; }).join(', '); },
    inqStatus: function (a) { return '상담 신청 상태 → ' + String(a.note || '').split(' ').slice(1).join(' '); },
    inqMemo: function () { return '상담 신청 메모 저장'; },
    inqPhone: function () { return '연락처 열람'; },
    inqDelete: function () { return '상담 신청 삭제'; },
    inqNote: function (a) { return '통화 기록 · ' + String(a.note || '').split(' ').slice(1).join(' '); },
    inqNoteDel: function () { return '통화 기록 지움'; },
  };
  var KINDS = [['', '전체'], ['content', '홈페이지 내용'], ['lead', '상담 신청'], ['publish', '반영'], ['login', '로그인']];
  function kindOf(a) { return a.action === 'cfgSet' ? 'content' : /^inq/.test(a.action) ? 'lead' : a.action === 'login' ? 'login' : /cfgRequest|published/.test(a.action) ? 'publish' : ''; }
  function chLoad(more) {
    if (ch.state === 'loading') return;
    ch.state = 'loading';
    var before = more && ch.rows && ch.rows.length ? ch.rows[ch.rows.length - 1].id : 0;
    AA.remote.admin('auditList', { n: 100, before: before }).then(function (r) {
      ch.rows = (more ? ch.rows || [] : []).concat(r.audits || []); ch.more = !!r.more; ch.state = 'ok';
    }, function (e) {
      if (e && e.message === 'login') { if (AA.sessionExpired) AA.sessionExpired(); return; }
      ch.state = 'error';
    }).then(function () { if (AA.route && AA.route.name === 'changes') AA.rerender(); });
  }
  function target(a) {
    if (!/^inq/.test(a.action)) return '';
    var id = String(a.note || '').split(' ')[0];
    var l = AA.leads.get(id);
    return l ? '<a class="ad-linkbtn" href="#/leads/' + esc(id) + '">' + esc(l.name) + ' · ' + esc(AA.fmt.md ? AA.fmt.md(l.createdAt) : AA.fmt.date(l.createdAt)) + '</a>' : '<span class="muted tnum">신청 ' + esc(id) + '(지금은 없음)</span>';
  }
  AA.views.changes = {
    render: function () {
      if (!ch.rows && ch.state !== 'error') chLoad(false);
      var rows = (ch.rows || []).filter(function (a) { return (!ch.kind || kindOf(a) === ch.kind) && (!ch.who || a.actor === ch.who); });
      var whos = []; (ch.rows || []).forEach(function (a) { if (a.actor && whos.indexOf(a.actor) < 0) whos.push(a.actor); });
      return AA.head({ no: AA.no('changes'), eyebrow: '홈페이지 설정', title: '변경 기록',
        lead: '누가 언제 무엇을 고쳤는지 서버에 남은 기록입니다. 로그인·내용 저장·반영 요청·상담 신청 처리와 연락처 열람이 모두 남고, 이 기록은 지울 수 없습니다.',
        actions: '<button class="ad-btn ad-btn--line ad-btn--sm" type="button" data-act="ch-reload">' + icon('undo') + '새로 불러오기</button>' }) +
        '<div class="ad-filters"><label class="ad-field"><span class="ad-field__label">무엇을</span>' + sel('ch-kind', KINDS, ch.kind, ' data-change="ch-f" data-k="kind"') + '</label>' +
        '<label class="ad-field"><span class="ad-field__label">누가</span>' + sel('ch-who', [['', '전체']].concat(whos.map(function (x) { return [x, x === 'build' ? '홈페이지 만들기(운영)' : x]; })), ch.who, ' data-change="ch-f" data-k="who"') + '</label></div>' +
        (ch.state === 'error' && !ch.rows ? '<p class="ad-note ad-note--warn"><span>' + icon('warn') + '</span><span>기록을 불러오지 못했습니다. <button class="ad-btn ad-btn--line ad-btn--sm" type="button" data-act="ch-reload">다시 불러오기</button></span></p>' : '') +
        (!ch.rows && ch.state !== 'error' ? '<p class="ad-loading">기록을 불러오는 중…</p>' :
          '<p class="ad-count">' + rows.length + '줄' + (ch.rows && rows.length !== ch.rows.length ? ' (불러온 ' + ch.rows.length + '줄 중)' : '') + '</p>' +
          '<div class="ad-table-wrap"><table class="ad-table ad-table--cards"><caption class="ad-sr">변경 기록</caption><thead><tr><th>때</th><th>누가</th><th>무엇을</th><th>대상</th></tr></thead><tbody>' +
          (rows.length ? rows.map(function (a) {
            var f = ACT[a.action];
            return '<tr class="no-check"><td data-label="때" class="tnum nw">' + esc(AA.fmt.dt(a.at)) + '</td><td data-label="누가">' + esc(a.actor === 'build' ? '홈페이지 만들기(운영)' : a.actor || '—') + '</td>' +
              '<td class="cell-head" data-label="무엇을">' + esc(f ? f(a) : a.action) + '</td><td data-label="대상">' + (target(a) || '<span class="muted">—</span>') + '</td></tr>';
          }).join('') : '<tr class="no-check"><td colspan="4">' + AA.emptyHtml('조건에 맞는 기록이 없습니다') + '</td></tr>') + '</tbody></table></div>' +
          (ch.more ? '<p style="margin-top:12px"><button class="ad-btn ad-btn--line ad-btn--sm" type="button" data-act="ch-more"' + (ch.state === 'loading' ? ' disabled' : '') + '>이전 기록 더 보기</button></p>' : '')) +
        '<section class="ad-card ad-sec" aria-labelledby="ch-role-t"><div class="ad-card__head"><div><h2 class="ad-card__title" id="ch-role-t">계정과 권한</h2><p class="ad-card__sub">계정은 서버에서 만듭니다 — 새 계정이 필요하면 운영 담당자에게 알려 주세요</p></div></div>' +
        '<div class="ad-table-wrap"><table class="ad-table"><thead><tr><th>권한</th><th>볼 수 있는 메뉴</th><th>할 수 있는 일</th></tr></thead><tbody>' +
        '<tr><td class="t-strong nw">관리자</td><td>모든 메뉴</td><td>상담 신청 처리·연락처 열람, 홈페이지 설정 저장, 반영 요청 보내기</td></tr>' +
        '<tr><td class="t-strong nw">편집자</td><td>콘텐츠(의료진·진료 페이지·질문 답·소식)</td><td>콘텐츠 초안 저장까지. 고객·분석·홈페이지 설정 메뉴가 보이지 않고 반영 요청도 보낼 수 없습니다</td></tr>' +
        '</tbody></table></div><p class="ad-field__hint" style="margin-top:10px">지금 들어온 계정: ' + esc(AA.who()) + ' · ' + esc(AA.ROLE_NAME[AA.role()] || '관리자') + '</p></section>';
    },
    on: {
      'ch-f': function (el) { ch[el.getAttribute('data-k')] = el.value; AA.rerender(); },
      'ch-reload': function () { ch.rows = null; ch.state = ''; chLoad(false); AA.rerender(); },
      'ch-more': function () { chLoad(true); AA.rerender(); },
    },
  };

  // ════════════════════════════════════════════════════════════════════════
  // AI 검색 성과표 — 준비도(이 홈페이지를 지금 읽어서 확인) + 관측 표(관측마다 출처가 다르다)
  // ════════════════════════════════════════════════════════════════════════
  var ae = { ready: null, state: '' };
  function readyLoad() {
    if (ae.state) return;
    ae.state = 'loading';
    var get = function (p) { return w.fetch('../' + p, { cache: 'no-store', credentials: 'omit' }).then(function (r) { return r.ok ? r.text() : null; }, function () { return null; }); };
    Promise.all([get('robots.txt'), get('sitemap.xml'), get('llms.txt'), get('')]).then(function (v) {
      var robots = v[0]; var sm = v[1]; var llms = v[2]; var home = v[3] || '';
      var blockAll = !!robots && /User-agent:\s*\*[\s\S]*?Disallow:\s*\/\s*(\n|$)/i.test(robots);
      var urls = sm ? (sm.match(/<loc>/g) || []).length : 0;
      var ld = (home.match(/<script[^>]+application\/ld\+json/gi) || []).length;
      var noindex = /<meta[^>]+name=["']robots["'][^>]+noindex/i.test(home);
      var canon = (home.match(/<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)/i) || [])[1] || '';
      ae.ready = { at: nowIso(), robots: robots != null, blockAll: blockAll, sitemap: sm != null, urls: urls, llms: llms != null, llmsLen: llms ? llms.length : 0, ld: ld, noindex: noindex, canon: canon };
      ae.state = 'ok';
    }).then(function () { if (AA.route && AA.route.name === 'aeo') AA.rerender(); });
  }
  function okBad(ok, t, warn) { return '<span class="ad-badge ad-badge--' + (ok ? 'done' : warn ? 'flag' : 'spam') + '">' + (ok ? icon('check') : '') + esc(t) + '</span>'; }
  var UNMEASURED = '<span class="ad-badge ad-badge--plain">미측정</span>';
  AA.views.aeo = {
    render: function () {
      readyLoad();
      AA.stats.load(30);
      var R = ae.ready;
      var S = AA.stats.get(30);
      var src = (S && S.src) || {};
      var searchIn = ['naver', 'google', 'daum', 'bing'].reduce(function (n, k) { return n + (src[k] || 0); }, 0);
      var aiIn = src.ai || 0;
      var visits = Object.keys(src).reduce(function (n, k) { return n + (src[k] || 0); }, 0);
      var st = AA.stats.state[30];
      var prod = (AA.seed.site || {}).productionOrigin || '';
      var readyRows = R ? [
        ['검색 로봇 허용(robots.txt)', R.robots ? (R.blockAll ? okBad(false, '모든 로봇을 막아 둠', true) : okBad(true, '허용')) : okBad(false, '파일 없음'), R.blockAll ? '시안 주소라 일부러 막아 두었습니다. 실제 주소로 옮길 때 엽니다.' : ''],
        ['검색 등록 금지 표시(noindex)', R.noindex ? okBad(false, '붙어 있음', true) : okBad(true, '없음'), R.noindex ? '시안 주소라 검색에 오르지 않게 해 두었습니다.' : ''],
        ['사이트맵(sitemap.xml)', R.sitemap ? okBad(true, '쪽 ' + R.urls + '개') : okBad(false, '파일 없음'), ''],
        ['AI용 안내 파일(llms.txt)', R.llms ? okBad(true, '있음 · ' + AA.num(R.llmsLen) + '자') : okBad(false, '파일 없음'), ''],
        ['홈 구조화 데이터(JSON-LD)', R.ld ? okBad(true, R.ld + '묶음') : okBad(false, '없음'), '병원·의사·진료 정보를 AI가 읽는 형식으로 붙인 것'],
        ['대표 주소(canonical)', R.canon ? '<code class="ad-code-in">' + esc(R.canon) + '</code>' : okBad(false, '없음'), ''],
      ] : null;
      var obs = [
        { k: '검색 색인', s: '구글·네이버가 홈페이지 쪽을 몇 개 담아 두었는지', src: '구글 서치 콘솔 · 네이버 서치어드바이저', v: UNMEASURED, why: DEMO ? '시안 주소는 검색 등록을 막아 두어 잴 것이 없습니다. 실제 주소(' + prod.replace(/^https:\/\//, '') + ')로 옮기고 두 곳에 등록한 뒤부터 잽니다.' : '서치 콘솔·서치어드바이저 등록과 숫자 연결이 필요합니다.' },
        { k: '검색 유입', s: '네이버·구글·다음·빙 검색에서 들어온 방문(최근 30일)', src: '사이트 운영 서버 방문 기록', v: DEMO ? UNMEASURED : st === 'ok' || S ? '<b class="tnum">' + AA.num(searchIn) + '</b>회 <span class="muted">· 전체 방문 ' + AA.num(visits) + '회</span>' : st === 'error' ? '<span class="muted">불러오지 못함</span>' : '<span class="muted">불러오는 중…</span>', why: DEMO ? '시안 주소에서는 방문 기록을 모으지 않습니다.' : '' },
        { k: 'AI 답에서 들어온 방문', s: 'ChatGPT·Perplexity·Gemini 답의 링크를 눌러 들어온 방문(최근 30일)', src: '사이트 운영 서버 방문 기록', v: DEMO ? UNMEASURED : st === 'ok' || S ? '<b class="tnum">' + AA.num(aiIn) + '</b>회' : st === 'error' ? '<span class="muted">불러오지 못함</span>' : '<span class="muted">불러오는 중…</span>', why: DEMO ? '시안 주소에서는 방문 기록을 모으지 않습니다.' : '링크를 누르지 않고 답만 읽은 경우는 셀 수 없습니다.' },
        { k: 'AI 답 인용', s: 'AI 답의 출처 목록에 이 홈페이지가 붙었는지', src: '환자 질문 세트를 AI에 물어 본 정기 측정', v: UNMEASURED, why: '물어 볼 질문 목록을 병원과 정하고 정기 측정을 연결한 뒤부터 잽니다.' },
        { k: 'AI 답 언급', s: 'AI 답 글에 병원 이름이 나왔는지', src: '같은 정기 측정', v: UNMEASURED, why: '인용과 같은 측정에서 함께 셉니다. 링크 없이 이름만 나온 경우도 따로 셉니다.' },
      ];
      return AA.head({ no: AA.no('aeo'), eyebrow: '분석', title: 'AI 검색 성과표',
        lead: 'AI 답과 검색에서 병원 홈페이지가 어떻게 보이는지 관측마다 따로 봅니다. 관측마다 출처가 달라 한 점수로 합치지 않고, 아직 잴 수 없는 칸은 ‘미측정’으로 둡니다.' }) +
        '<section class="ad-card ad-sec" aria-labelledby="ae-ready-t"><div class="ad-card__head"><div><h2 class="ad-card__title" id="ae-ready-t">AEO 준비도</h2><p class="ad-card__sub">AI·검색 로봇이 이 홈페이지를 읽을 수 있게 되어 있는지 — 지금 열린 홈페이지 파일을 읽어 확인했습니다' + (R ? ' · ' + esc(AA.fmt.dt(R.at)) : '') + '</p></div></div>' +
        (R ? '<div class="ad-table-wrap"><table class="ad-table ad-table--cards"><thead><tr><th>항목</th><th>지금 상태</th><th>설명</th></tr></thead><tbody>' + readyRows.map(function (r) {
          return '<tr class="no-check"><td class="cell-head" data-label="항목">' + esc(r[0]) + '</td><td data-label="지금 상태">' + r[1] + '</td><td data-label="설명" class="t-cell-sm">' + esc(r[2] || '') + '</td></tr>';
        }).join('') + '</tbody></table></div>' : '<p class="ad-loading">홈페이지 파일을 읽는 중…</p>') + '</section>' +
        '<section class="ad-card ad-sec" aria-labelledby="ae-obs-t"><div class="ad-card__head"><div><h2 class="ad-card__title" id="ae-obs-t">관측별 성과</h2><p class="ad-card__sub">네 가지 관측은 출처가 서로 달라 따로 봅니다</p></div></div>' +
        '<div class="ad-table-wrap"><table class="ad-table ad-table--cards"><thead><tr><th>관측</th><th>무엇을 보나</th><th>출처</th><th>값</th><th>잴 수 있게 되려면</th></tr></thead><tbody>' +
        obs.map(function (o) {
          return '<tr class="no-check"><td class="cell-head nw" data-label="관측">' + esc(o.k) + '</td><td data-label="무엇을 보나" class="t-cell-sm">' + esc(o.s) + '</td><td data-label="출처" class="t-cell-sm">' + esc(o.src) + '</td><td data-label="값">' + o.v + '</td><td data-label="잴 수 있게 되려면" class="t-cell-sm">' + esc(o.why || '—') + '</td></tr>';
        }).join('') + '</tbody></table></div></section>';
    },
  };
})();
